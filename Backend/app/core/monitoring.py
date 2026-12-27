"""
Request monitoring that needs no outside service.

Counts every API answer since the server started: how many, how many failed (5xx), and how long they took. An
unexpected error gets a short reference that the visitor sees and the server log holds, so one can be matched to the
other. Kept in memory only: a restart (Render's free plan restarts often) begins again, and each server process counts
for itself.

Privacy: only the route pattern ("/sos/{sos_id}"), the method, the status and the time taken are kept. Never the real
address, the query, the body, a header or who asked; an error keeps its type, not its message.
"""

import logging
import time
from collections import Counter, deque
from datetime import datetime, timezone
from uuid import uuid4

from fastapi import Request
from fastapi.responses import JSONResponse

log = logging.getLogger("rokkha.monitoring")

RECENT_TIMES = 1000   # answers used for the usual and slow response times
RECENT_ERRORS = 20
SLOW_MS = 3000


class Monitor:

    def __init__(self):
        self.reset()

    def reset(self) -> None:
        self.started_at = datetime.now(timezone.utc)
        self.requests = 0
        self.status = Counter()
        self.failed_routes = Counter()
        self.slow = 0
        self.times: deque[float] = deque(maxlen=RECENT_TIMES)
        self.errors: deque[dict] = deque(maxlen=RECENT_ERRORS)

    def record(self, route: str, status: int, ms: float) -> None:
        self.requests += 1
        self.status[f"{status // 100}xx"] += 1
        self.times.append(ms)
        self.slow += ms >= SLOW_MS
        if status >= 500:
            self.failed_routes[route] += 1

    def record_error(self, reference: str, route: str, error: Exception) -> None:
        self.errors.appendleft({"reference": reference, "at": datetime.now(timezone.utc), "route": route,
                                "type": type(error).__name__})

    def snapshot(self) -> dict:
        times = sorted(self.times)

        def at(share: float) -> float | None:
            return round(times[min(len(times) - 1, int(len(times) * share))], 1) if times else None

        return {
            "available": True,
            "since": self.started_at,
            "requests": self.requests,
            "by_status": dict(self.status),
            "server_errors": self.status["5xx"],
            "failed_routes": [{"route": r, "count": c} for r, c in self.failed_routes.most_common(10)],
            "recent_errors": list(self.errors),
            "slow_requests": self.slow,
            "response_ms": {"median": at(0.5), "p95": at(0.95), "measured_on": len(times)},
            "note": "Counted by this server process since it last started; a restart begins again. No addresses, "
                    "message texts or people are recorded.",
        }


monitor = Monitor()


def _route(request: Request) -> str:
    # The pattern, never the address itself: an address can hold an id or a coordinate.
    route = request.scope.get("route")
    return f"{request.method} {getattr(route, 'path', '(no such page)')}"


async def watch_requests(request: Request, call_next):

    started = time.perf_counter()

    try:
        response = await call_next(request)

    except Exception as error:  # noqa: BLE001  (logged with its full trace; the visitor gets a reference, not details)
        reference = uuid4().hex[:8]
        route = _route(request)
        log.exception("Unexpected error %s on %s", reference, route)
        monitor.record_error(reference, route, error)
        response = JSONResponse(status_code=500, content={
            "detail": f"Something went wrong on our side. Reference: {reference}. In danger, call 999."})

    monitor.record(_route(request), response.status_code, (time.perf_counter() - started) * 1000)
    return response
