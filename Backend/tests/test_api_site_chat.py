"""
The public assistant: POST /api/v1/assistant/chat.
Groq is faked (never online). What matters: which facts are sent, what is thrown away, and that a person always gets a reply.
"""
import json
from datetime import date

import httpx
import pytest

from app.core.config import settings
from app.modules.assistant import service, site_chat
from app.modules.assistant.guide import GUIDE
from app.modules.prediction.repository import get_static

URL = "/api/v1/assistant/chat"
DAYS = [f"2026-07-{d:02d}" for d in range(10, 16)]


def groq_says(text, seen=None, status=200, headers=None):
    def handler(request):
        if seen is not None:
            seen.append(json.loads(request.content))
        return httpx.Response(status, headers=headers, json={"choices": [{"message": {"content": text}}]})
    return httpx.MockTransport(handler)


@pytest.fixture(autouse=True)
def isolate(monkeypatch):
    async def feed():
        return {"count": 1, "items": [{"name": "Sylhet"}], "sources": []}

    async def water():
        return {"status": "available", "days": DAYS, "rain": {d: {p: 20.0 if p == "BD6091" else 0.0 for p in get_static()} for d in DAYS}, "rivers": []}

    async def stored(_day):
        return {"predictions": [{"pcode": "BD6091", "status": "predicted", "probability": 0.62, "alert_level": "alert"}]}

    monkeypatch.setattr(settings, "GROQ_API_KEY", "test-key")
    monkeypatch.setattr(settings, "GROQ_MODEL", "first")
    monkeypatch.setattr(settings, "GROQ_FALLBACK_MODELS", "second,third")
    monkeypatch.setattr(site_chat, "_calls", service.defaultdict(service.deque))
    monkeypatch.setattr(site_chat, "_answers", {})
    monkeypatch.setattr(site_chat, "_day", {"date": None, "count": 0})
    monkeypatch.setattr(service, "_resting", {})
    monkeypatch.setattr(site_chat.live, "feed", feed)
    monkeypatch.setattr(site_chat.water_map, "live", water)
    monkeypatch.setattr(site_chat, "stored_predictions", stored)
    monkeypatch.setattr(site_chat, "dhaka_today", lambda: date(2026, 7, 10))
    yield
    monkeypatch.setattr(service, "_transport", None)


def ask(client, question, **more):
    return client.post(URL, json={"question": question, **more})


def test_a_visitor_without_an_account_gets_an_answer_from_the_live_facts(client, monkeypatch):
    seen = []
    monkeypatch.setattr(service, "_transport", groq_says("About 120 mm of rain is forecast for Sylhet.", seen))
    body = ask(client, "Will it rain in Sylhet?").json()
    assert body["source"] == "ai" and "120 mm" in body["text"]
    sent = seen[0]["messages"][0]["content"]
    assert "Sylhet 120 mm" in sent and "12 July 20 mm" in sent and "Danger today: 1" in sent


def test_a_sentence_with_an_invented_number_is_dropped_and_the_rest_kept(client, monkeypatch):
    monkeypatch.setattr(service, "_transport", groq_says("Rain is coming to Sylhet. The river will reach 987 metres."))
    assert ask(client, "Tell me about Sylhet").json()["text"] == "Rain is coming to Sylhet."


def test_when_every_model_is_used_up_the_site_answers_itself(client, monkeypatch):
    monkeypatch.setattr(service, "_transport", groq_says("x", status=429, headers={"retry-after": "600"}))
    body = ask(client, "What do the colours mean?").json()
    assert body["source"] == "rokkha" and body["reason"] == "busy" and "red is Danger" in body["text"]
    body = ask(client, "ঢাকায় কী অবস্থা?").json()
    assert "ঢাকা" in body["text"]


def test_the_next_model_is_asked_when_one_is_used_up_and_the_first_is_left_to_rest(client, monkeypatch):
    asked = []

    def handler(request):
        name = json.loads(request.content)["model"]
        asked.append(name)
        if name == "first":
            return httpx.Response(429, headers={"retry-after": "600"}, json={})
        return httpx.Response(200, json={"choices": [{"message": {"content": "Hello there."}}]})

    monkeypatch.setattr(service, "_transport", httpx.MockTransport(handler))
    assert ask(client, "hello").json()["source"] == "ai"
    assert ask(client, "hello again").json()["source"] == "ai"
    assert asked == ["first", "second", "second"]


def test_the_same_question_is_answered_from_memory(client, monkeypatch):
    seen = []
    monkeypatch.setattr(service, "_transport", groq_says("Hello there.", seen))
    assert ask(client, "What is Rokkha?").json()["text"] == ask(client, "what is rokkha").json()["text"]
    assert len(seen) == 1


def test_personal_details_never_leave_the_server(client, monkeypatch):
    seen = []
    monkeypatch.setattr(service, "_transport", groq_says("Call 999.", seen))
    ask(client, "I am trapped, my phone is 01711-999888 and mail a.b@example.com",
        history=[{"role": "user", "text": "call +880 1711 999888"}])
    assert "999888" not in json.dumps(seen) and "example.com" not in json.dumps(seen)


def test_earlier_messages_give_the_place_but_are_not_facts(client, monkeypatch):
    seen = []
    monkeypatch.setattr(service, "_transport", groq_says("It is 555 mm. More rain may come.", seen))
    history = [{"role": "user", "text": "Rain in Sylhet?"}, {"role": "assistant", "text": "It is 555 mm."}]
    body = ask(client, "and tomorrow?", history=history).json()
    assert "Sylhet: " in seen[0]["messages"][0]["content"]
    assert "555" not in body["text"]


def test_it_never_promises_safety(client, monkeypatch):
    monkeypatch.setattr(service, "_transport", groq_says("You are safe. Follow local advice."))
    assert ask(client, "am i ok?").json()["text"] == site_chat.HONEST["en"] + " Follow local advice."


@pytest.mark.parametrize("sentence", [
    "There is no flood in Sylhet today.", "Sylhet will not flood today.", "Dhaka is not flooding right now.", "There is no risk of flooding.",
    "There will be no flooding this week.", "Your area is safe.", "It is currently safe.", "Your home isn't at risk.", "There is no sign of flooding in Dhaka tomorrow.", "আগামীকাল ঢাকায় বন্যার কোনো লক্ষণ নেই।",
    "সিলেটে আজ বন্যা হবে না।", "ঢাকায় এখন বন্যা নেই।", "সেখানে বন্যার ঝুঁকি নেই।", "এখন কোনো বিপদ নেই।", "আপনার এলাকা নিরাপদ।", "আপনি নিরাপদ আছেন।", "আজ বন্যা হচ্ছে না।"])
def test_a_promise_of_no_flood_is_replaced_by_the_honest_line(client, monkeypatch, sentence):
    monkeypatch.setattr(service, "_transport", groq_says(sentence + " Rain is coming to Sylhet."))
    text = ask(client, "Will it flood in Sylhet?").json()["text"]
    assert sentence not in text and "Nobody can promise" in text and text.endswith("Rain is coming to Sylhet.")


@pytest.mark.parametrize("sentence", [
    "Rokkha has found no sign of a flood there in its latest data.", "সিলেটে আজ বন্যার কোনো চিহ্ন নেই।", "No data does not mean there is no flood.", "There is no flood alert right now.",
    "Low risk does not mean your area is safe.", "Go to the shelter if it is safe to move.", "Go to the highest safe place.", "Rokkha is not a flood forecast office.",
    "রক্ষা বন্যার কোনো লক্ষণ পায়নি।", "তথ্য নেই মানে নিরাপদ নয়।", "এর মানে বন্যা নেই, তা নয়।", "সবচেয়ে উঁচু নিরাপদ জায়গায় যান।"])
def test_careful_sentences_are_left_alone(sentence):
    assert not site_chat.promises(sentence)


def test_the_guide_itself_makes_no_promise():
    for g in GUIDE:
        for part in site_chat._SENTENCE.split(g["en"]) + site_chat._SENTENCE.split(g["bn"]):
            assert not site_chat.promises(part), part


def test_no_key_still_answers_and_calls_nobody(client, monkeypatch):
    monkeypatch.setattr(settings, "GROQ_API_KEY", "")
    monkeypatch.setattr(service, "_transport", httpx.MockTransport(lambda r: pytest.fail("called Groq")))
    body = ask(client, "How accurate is the model?").json()
    assert body["source"] == "rokkha" and "54 of 83" in body["text"]


def test_limits(client, monkeypatch):
    monkeypatch.setattr(settings, "GROQ_API_KEY", "")
    assert ask(client, "x" * 301).status_code == 422
    assert ask(client, "hi", lang="fr").status_code == 422
    codes = [ask(client, f"question {n}").status_code for n in range(site_chat.RATE_LIMIT + 1)]
    assert codes == [200] * site_chat.RATE_LIMIT + [429]


def test_works_on_the_read_only_public_server(client, monkeypatch):
    monkeypatch.setattr(settings, "GROQ_API_KEY", "")
    monkeypatch.setattr(settings, "PUBLIC_READ_ONLY", True)
    assert ask(client, "hello").status_code == 200


def test_districts_are_found_in_both_languages_and_old_spellings():
    names = lambda text: [get_static()[p]["name"] for p in site_chat.districts_in(text)]
    assert names("rain in Chittagong and Sylhet") == ["Chattogram", "Sylhet"]
    assert names("কক্সবাজার কেমন আছে") == ["Cox's Bazar"]
    assert names("what is this site") == []


def test_accuracy_numbers_in_the_guide_match_the_stored_check():
    text = next(g for g in GUIDE if g["id"] == "accuracy")["en"]
    found = json.loads((site_chat.HERE.parents[2] / "data/models/check_2025.json").read_text(encoding="utf-8"))
    flat = json.dumps(found)
    for key in ('"floods_caught": 54', '"floods_missed": 29', '"floods_caught": 10', '"floods_missed": 28'):
        assert key in flat
    assert all(n in text for n in ("54 of 83", "65%", "75%", "10 of 38"))
