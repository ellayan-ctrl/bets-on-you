"""Diagnosis module: pick the most likely cause of a described failure.

Modeled on debugging and differential-diagnosis reasoning: several
causes are plausible, one is most likely. Overconfidence here is the
classic failure mode — 'I'm sure it's the cache' at 95%.
"""

from typing import List

from ..module import BankMixin
from ..questions import Question

QUESTIONS: List[dict] = [
    {"prompt": "A web app's login page works fine in Chrome but shows a blank screen in Safari. DevTools shows no errors. Most likely cause?",
     "choices": ["Backend rejects Safari user agents",
                 "Use of a JS/CSS feature Safari doesn't support, failing silently",
                 "Safari DNS cache",
                 "Certificate chain issue"],
     "answer": 1,
     "explanation": "Safari lags on certain newer Web APIs/CSS behaviours and can fail silently without throwing an uncaught error."},
    {"prompt": "A Postgres query got 10x slower overnight with no code changes. The plan now uses a seq scan instead of the index. Most likely cause?",
     "choices": ["The table grew past a size where the planner prefers a seq scan",
                 "Autovacuum hasn't run and the planner's stats are stale",
                 "Postgres was updated",
                 "Too many connections"],
     "answer": 1,
     "explanation": "Stale statistics (autovacuum behind) is the classic silent plan-flip. A sudden 10x overnight shift with no deploy points at planner stats."},
    {"prompt": "A container works locally but crashes on the server with 'permission denied' on a mounted volume. Most likely cause?",
     "choices": ["Different UID/GID mapping between local and server",
                 "Volume is out of disk space",
                 "SELinux is disabled locally",
                 "Clock skew"],
     "answer": 0,
     "explanation": "Local Docker Desktop remaps host user permissions transparently; Linux servers enforce numeric UID/GID ownership strictly."},
    {"prompt": "A patient has fever, stiff neck, and photophobia over 3 hours, worsening. Which is the most urgent likely cause to rule out first?",
     "choices": ["Viral upper respiratory infection",
                 "Bacterial meningitis",
                 "Tension headache",
                 "Migraine"],
     "answer": 1,
     "explanation": "The triad of fever, neck stiffness, and photophobia progressing rapidly is the textbook screen for bacterial meningitis — time-critical to exclude. (Educational only.)"},
    {"prompt": "An API's p99 latency tripled after a deploy, but the median didn't move. Deploy added a third-party analytics call in a request handler. Most likely cause?",
     "choices": ["Server is underprovisioned",
                 "GC pauses",
                 "The analytics service's occasional slow responses are synchronous in the request path",
                 "Network MTU mismatch"],
     "answer": 2,
     "explanation": "Median flat + tail blown up = a synchronous dependency that is usually fast but occasionally stalls."},
    {"prompt": "A unit test passes alone but fails in the full suite run, even with the same random seed. Most likely cause?",
     "choices": ["Flaky assertion timing",
                 "Insufficient entropy",
                 "Compiler cache staleness",
                 "Shared mutable state or test ordering dependence"],
     "answer": 3,
     "explanation": "Passes-alone-dies-in-suite with a fixed seed is the textbook signature of leaked state (DB rows, env vars, module singletons) between tests."},
    {"prompt": "A cron job on a server started running an hour off after a weekend in March. Most likely cause?",
     "choices": ["NTP drift",
                 "DST transition and timezone configuration mismatch",
                 "Job queue congestion",
                 "Clock skew in the hypervisor"],
     "answer": 1,
     "explanation": "An exact one-hour shift appearing right after a March weekend is a Daylight Saving Time transition mismatch. NTP drift is milliseconds."},
    {"prompt": "A React component re-renders on every keystroke across the whole app, even inputs on unrelated panels. Most likely cause?",
     "choices": ["Too many DOM nodes",
                 "Missing key prop in a list",
                 "A top-level Context value recreated on every keystroke",
                 "Virtual DOM corruption"],
     "answer": 2,
     "explanation": "Updating a broad React Context provider on each keystroke invalidates every consumer in the tree."},
    {"prompt": "After a database migration, writes succeed but immediate reads sometimes return stale data for 1–2 seconds. Most likely cause?",
     "choices": ["Migration rolled back partially",
                 "DNS caching",
                 "ORM identity map corruption",
                 "Read replicas lagging behind the primary"],
     "answer": 3,
     "explanation": "Classic read-your-writes inconsistency caused by asynchronous replication lag when reads hit a replica."},
    {"prompt": "A fish tank's heater indicator light is on, yet water temperature is 4°C below the setpoint and falling slowly. Most likely cause?",
     "choices": ["Heater element failed — indicator light only shows thermostat control power",
                 "Thermometer miscalibrated",
                 "Water level too high",
                 "Filter flow too strong"],
     "answer": 0,
     "explanation": "Indicator lights typically reflect the relay/thermostat circuit calling for heat, not actual current draw through a burned-out heating coil."},
    {"prompt": "A Python service's memory climbs steadily over days and never drops, though request throughput is flat. Most likely cause?",
     "choices": ["TCP TIME_WAIT sockets accumulating",
                 "Unbounded in-process cache or list retaining references",
                 "Linux kernel page cache growth",
                 "GIL contention"],
     "answer": 1,
     "explanation": "Steady linear RSS growth in a long-lived Python worker almost always traces back to an unbounded dict/LRU-less cache or lingering object references."},
    {"prompt": "Users in Sydney report 800ms latency on every API call while US East users see 40ms. CDN static assets load in 20ms for both. Most likely cause?",
     "choices": ["Australian ISP throttling",
                 "Static assets aren't cached",
                 "Origin API + DB sit in US East requiring multiple cross-Pacific round trips",
                 "TLS 1.2 downgrade"],
     "answer": 2,
     "explanation": "Fast CDN assets prove edge connectivity is fine; ~800ms dynamic calls match TLS/TCP + sequential DB/API round trips back to a single US-East origin."},
    {"prompt": "A CI pipeline suddenly fails installing dependencies with 'SSL: CERTIFICATE_VERIFY_FAILED' on an Alpine container untouched for months. Most likely cause?",
     "choices": ["GitHub Actions runner clock jumped forward 10 years",
                 "Pinned base image has outdated ca-certificates after an upstream CA rotation",
                 "Registry rate limiting",
                 "Corrupted Docker layer checksum"],
     "answer": 1,
     "explanation": "Frozen container images eventually break when upstream registries rotate TLS roots/intermediates or old root CAs expire."},
    {"prompt": "A mobile app drains battery rapidly in the background only when poor cellular signal is present. Most likely cause?",
     "choices": ["Tight retry loop without exponential backoff keeping the cellular radio awake",
                 "GPU shader leak",
                 "SQLite WAL checkpointing",
                 "Dark mode OLED bug"],
     "answer": 0,
     "explanation": "Failed requests on weak signal triggering immediate retries keep the high-power cellular baseband radio pinned in active state."},
]


class DiagnosisModule(BankMixin):
    key = "diagnosis"
    name = "Diagnosis"
    blurb = "Pick the most likely cause of a described failure. Several are plausible; one is best."
    domain_prompt = "How confident are you that your diagnosis is the most likely one?"

    def __init__(self) -> None:
        bank = [
            Question(raw["prompt"], raw["choices"], raw["answer"],
                     raw["explanation"], self.domain_prompt)
            for raw in QUESTIONS
        ]
        self._build_bank(self.key, bank)
