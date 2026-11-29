# 0006. The server watches the call

Amends 0001 and 0005.

## Context

0005 made the server the judge of her answers, but what the voice said was checked in the browser. A tampered browser could not pass a fact, yet it could make Samjha say anything, including a figure that is not in the loan.

OpenAI lets a server open a second connection to a call the browser created (the call id comes back in the `Location` header of `/v1/realtime/calls`). We checked three things on a real call before building on it: that connection sees every event of the call, including the transcript of speech the browser asked for; a second short connection's `session.update` reaches it as `session.updated`; and it can cancel a response and clear the audio mid-sentence. `response.created` does not carry the instructions the browser sent, so the watch cannot learn the lines from the browser's request.

## Decision

- `/api/realtime` keeps the call id, puts it in the signed session token, and starts a watch on the call that lasts as long as the call.
- `/api/turn` opens a short connection to the call when the answer arrives and, once it has the verdict, writes the turn's lines into the call's session instructions. The watch reads them from `session.updated`.
- The lines are signed with the server secret, bound to the session id, and numbered by ledger length. The call is created with signed instructions too: any `session.update` from the browser echoes the session's instructions to the watch, and unsigned ones at that moment would lock it before the greeting.
- The browser can write session instructions too; unsigned instructions lock the watch so that any speech is stopped, and an older signed hand-over never replaces a newer one.
- The watch judges every response against those lines with the same pure checks the browser uses, and cancels what fails. The browser keeps its own check and plays the checked recording; when the server cancels something the browser did not fault, the browser plays the lines too.

## Consequences

- The server still shares nothing between instances: the watch learns the lines from the call, and the call id travels in the token. 0001's "no session state" holds for grading and release.
- The server now holds one connection per live call. In Docker the process holds it for the whole call. On serverless hosting the route keeps its function alive with `after()` for as long as one may run (280 s of a 300 s limit); the token records when the watch ends, and after that `/api/turn` reports `speechCheck: "browser"`. A reconnect starts a new watch. Checked on the live serverless deployment: the watch cancelled forged speech three seconds and a minute into a call, and a turn's hand-over was confirmed there. The end of the 280 s window was not tested.
- Attaching to a call is not always reliable: in testing one attach hung. A failed attach is retried, and the hand-over has one bounded wait, so the worst case is a turn that falls back to the browser's check, not a turn that stalls.
- A transcript can only be judged once it exists. A short forged sentence with no figure in it is over before anything can stop it; what the watch guarantees is that a figure or weekday the server did not give is cut, and that longer speech off its lines is cut at the end of the response.
- There is about a second between the call starting and the watch attaching, during which only the browser's check applies.
- On reconnect the watch starts from the record of what Samjha last said, which keeps the words but not whether each line was to be said as written; until the next turn it holds that speech to its figures and weekdays only.
- If the hand-over fails, the watch still holds the previous turn's lines and stops the new speech; the browser then plays the checked recording. Slower, never wrong.
