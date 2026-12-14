# Sprint 215 — closeout addendum

Correction, 2026-12-13. Card substrate tests 2-R6 was not whole. `tests/orchestration/prompts/test_session_compaction_real_model.py` overrode the Ollama responder's private `_async_chat` and called its private `_request` in two places, the call the card names. The close said tests that reach the Ollama responder's private names were left, and no card took them. `scripts/check_private_imports.py` does not see a private name reached through `self` in a subclass.

The request builder is public: `OllamaResponder.chat_request`, by this sprint's own rule that a private name other code needs drops its underscore. The test calls it, and its override of `_async_chat` is gone, because a session streams a plain reply through `astream_tools` and `astream_chat` (`orchestration/session/driver_stream.py`, `plain_call`) and never reached it. The test passes on `qwen2.5:7b-instruct` with its assertions unchanged.

`scripts/baselines/private_imports.json` held 16 findings that no longer exist, one of them for `test_respond_streaming_frames.py`, another file of 2-R6. It holds 56 findings in 35 files, from 72 in 47; none was added.
