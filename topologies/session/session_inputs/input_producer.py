# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""`SESSION_INPUT`, the Producer of every event that reaches a session from outside its run."""

from __future__ import annotations

from substrate import Producer, input_producer
from topologies.session.events import FileWritten
from topologies.session.events import InterruptRequested
from topologies.session.events import SessionEndRequested
from topologies.session.events import TopologyRunStarted
from topologies.session.events import UserMessage
from topologies.session.session_vocabulary.kinds import SessionProducerKind

type SessionInput = (
    UserMessage | SessionEndRequested | InterruptRequested | FileWritten | TopologyRunStarted
)

SESSION_INPUT: Producer[SessionInput, SessionInput] = input_producer(
    UserMessage,
    SessionEndRequested,
    InterruptRequested,
    FileWritten,
    TopologyRunStarted,
    name=SessionProducerKind.SESSION_INPUT,
)
