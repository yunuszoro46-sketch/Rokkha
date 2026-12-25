from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field

from app.modules.assistant import context, service, site_chat
from app.modules.operations import access

router = APIRouter(prefix="/assistant", tags=["Assistant"])


class ExplainRequest(BaseModel):
    question: str = Field(min_length=2, max_length=service.MAX_QUESTION_CHARS)
    facts: list[str] = Field(min_length=1, max_length=service.MAX_FACTS)
    lang: str = Field(default="en", pattern="^(en|bn)$")


class ExplainResponse(BaseModel):
    # "ai" = written by the language model from the facts; "unavailable" = show the facts as they are.
    source: str
    text: str | None = None


def _caller(request: Request) -> str:
    # Cloudflare overwrites CF-Connecting-IP; X-Forwarded-For can be faked, so it is not used.
    return request.headers.get("cf-connecting-ip", "").strip() or (request.client.host if request.client else "unknown")


@router.post("/explain", response_model=ExplainResponse)
async def explain(data: ExplainRequest, request: Request):
    """Plain-language wording of facts the page already holds. Never a forecast, never new places."""
    facts = [f.strip()[: service.MAX_FACT_CHARS] for f in data.facts if f.strip()]
    if not facts or not service.configured() or not service.allowed(_caller(request)):
        return ExplainResponse(source="unavailable")
    text = await service.explain(data.question.strip(), facts, data.lang == "bn")
    return ExplainResponse(source="ai", text=text) if text else ExplainResponse(source="unavailable")


class AskRequest(BaseModel):
    question: str = Field(min_length=2, max_length=service.MAX_QUESTION_CHARS)
    lang: str = Field(default="en", pattern="^(en|bn)$")


class AskSection(BaseModel):
    kind: str
    label: str
    as_of: str


class AskResponse(BaseModel):
    # "ai" = written by the language model from the records listed in `sections`; "unavailable" = the reason says why.
    source: str
    text: str | None = None
    reason: str = "ok"
    generated_at: str | None = None
    sections: list[AskSection] = []


@router.post("/ask", response_model=AskResponse)
async def ask(data: AskRequest, user: dict = Depends(access.moderator)):
    """A coordinator's question, answered by the language model from facts the SERVER collects (never the browser).

    Advisory only: it reads the shared picture and the flood estimates, de-identified, and changes nothing."""
    if not service.configured():
        return AskResponse(source="unavailable", reason="not_configured")
    if not service.ask_allowed(str(user.get("id") or user.get("email") or "admin")):
        return AskResponse(source="unavailable", reason="rate_limited")
    text, meta = await context.build(user)
    answer, reason = await service.ask(data.question.strip(), text, data.lang == "bn")
    if answer is None:
        return AskResponse(source="unavailable", reason=reason, generated_at=meta["generated_at"], sections=meta["sections"])
    return AskResponse(source="ai", text=answer, generated_at=meta["generated_at"], sections=meta["sections"])


class ChatTurn(BaseModel):
    role: str = Field(pattern="^(user|assistant)$")
    text: str = Field(max_length=1200)


class ChatRequest(BaseModel):
    question: str = Field(min_length=1, max_length=service.MAX_QUESTION_CHARS)
    lang: str = Field(default="en", pattern="^(en|bn)$")
    history: list[ChatTurn] = Field(default=[], max_length=12)


class ChatResponse(BaseModel):
    text: str
    # "ai" = worded by the language model from the site's facts; "rokkha" = the same facts, written by the site itself.
    source: str
    reason: str
    link: str | None = None
    answered_at: str | None = None


@router.post("/chat", response_model=ChatResponse)
async def chat(data: ChatRequest, request: Request):
    """Any question about Rokkha, floods, rain, rivers or a district. The server supplies the facts; nothing is stored."""
    if not site_chat.allowed(_caller(request)):
        raise HTTPException(status_code=429, detail="Too many questions in a minute. Please wait a little.")
    return ChatResponse(**await site_chat.reply(data.question, [h.model_dump() for h in data.history], data.lang == "bn"))
