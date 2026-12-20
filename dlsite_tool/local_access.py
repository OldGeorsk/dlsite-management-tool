from __future__ import annotations

import secrets
import threading
from collections import OrderedDict


class SessionTokens:
    def __init__(self, capacity: int = 64) -> None:
        self.capacity = capacity
        self._tokens: OrderedDict[str, None] = OrderedDict()
        self._lock = threading.Lock()

    def issue(self) -> str:
        token = secrets.token_urlsafe(32)
        with self._lock:
            self._tokens[token] = None
            while len(self._tokens) > self.capacity:
                self._tokens.popitem(last=False)
        return token

    def valid(self, token: str) -> bool:
        with self._lock:
            return bool(token) and token in self._tokens
