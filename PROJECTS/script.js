// ---------- Sound effects (synthesized with the Web Audio API, no audio files) ----------
// Browsers only allow sound after the visitor clicks or presses a key, so the context is created
// on the first such gesture. Until then every sound call is silently skipped.
const sfx = (() => {
    const AC = window.AudioContext || window.webkitAudioContext;
    let ac = null, master = null, noiseBuf = null;
    let enabled = true, lastGlitch = 0, lastEntrance = 0;
    try { enabled = localStorage.getItem("sfx") !== "off"; } catch (_) {}

    const running = () => !!(ac && ac.state === "running");
    const ready = () => enabled && running();

    function unlock() {
        if (!AC) return;
        if (!ac) {
            ac = new AC();
            master = ac.createGain();
            master.gain.value = 0.35;                 // overall volume
            master.connect(ac.destination);
            noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
            const d = noiseBuf.getChannelData(0);
            for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        }
        if (ac.state === "suspended") ac.resume().catch(() => {});
    }
    ["pointerdown", "pointerup", "click", "keydown", "touchend"].forEach((t) =>
        window.addEventListener(t, unlock, { capture: true, passive: true }));

    function tone({ f = 440, f2 = null, dur = 0.1, type = "square", vol = 0.1, delay = 0 }) {
        const t = ac.currentTime + delay;
        const o = ac.createOscillator(), g = ac.createGain();
        o.type = type;
        o.frequency.setValueAtTime(f, t);
        if (f2) o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + dur);
        g.gain.setValueAtTime(vol, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        o.connect(g); g.connect(master);
        o.start(t); o.stop(t + dur + 0.02);
    }
    function noise({ dur = 0.1, vol = 0.12, delay = 0, f = 2500, to = null, q = 1, type = "bandpass" }) {
        const t = ac.currentTime + delay;
        const src = ac.createBufferSource();
        src.buffer = noiseBuf;
        const flt = ac.createBiquadFilter();
        flt.type = type; flt.Q.value = q;
        flt.frequency.setValueAtTime(f, t);
        if (to) flt.frequency.exponentialRampToValueAtTime(to, t + dur);
        const g = ac.createGain();
        g.gain.setValueAtTime(vol, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        src.connect(flt); flt.connect(g); g.connect(master);
        src.start(t, Math.random() * Math.max(0, 1 - dur - 0.05));
        src.stop(t + dur + 0.02);
    }

    return {
        supported: !!AC,
        unlock, running,
        isEnabled: () => enabled,
        setEnabled(v) {
            enabled = !!v;
            try { localStorage.setItem("sfx", enabled ? "on" : "off"); } catch (_) {}
        },
        // tiny digital crackle: used for every text glitch (level < 1 = quieter repeat)
        glitch(level = 1) {
            if (!ready()) return;
            const now = performance.now();
            if (now - lastGlitch < 60) return;
            lastGlitch = now;
            noise({ dur: 0.05 + Math.random() * 0.06, vol: 0.1 * level, f: 1500 + Math.random() * 3500, q: 2 });
            tone({ f: 180 + Math.random() * 700, f2: 60 + Math.random() * 120, dur: 0.06, vol: 0.05 * level });
            if (Math.random() < 0.5) tone({ f: 900 + Math.random() * 1500, dur: 0.03, vol: 0.04 * level, delay: 0.05 });
        },
        // project card "screen turns on"
        zap() {
            if (!ready()) return;
            lastGlitch = performance.now();
            noise({ dur: 0.25, vol: 0.14, f: 500, to: 6000, q: 1.2 });
            tone({ f: 200, f2: 1400, dur: 0.2, type: "sawtooth", vol: 0.05 });
        },
        // section flashes in: static burst + stuttering beeps
        entrance() {
            if (!ready()) return;
            const now = performance.now();
            if (now - lastEntrance < 350) return;
            lastEntrance = now;
            noise({ dur: 0.35, vol: 0.16, f: 6000, to: 600, q: 0.8 });
            [0, 0.08, 0.16, 0.24].forEach((d) => tone({ f: 300 + Math.random() * 900, dur: 0.04, vol: 0.06, delay: d }));
            tone({ f: 140, f2: 420, dur: 0.3, type: "sawtooth", vol: 0.05 });
        },
        bootStart() {
            if (!ready()) return;
            noise({ dur: 0.3, vol: 0.14, f: 300, to: 3500, q: 0.9 });
            tone({ f: 60, f2: 220, dur: 0.35, type: "sawtooth", vol: 0.07 });
        },
        bootBeep(i) {
            if (!ready()) return;
            tone({ f: 480 + i * 70, dur: 0.07, vol: 0.09 });
        },
        bootReady() {
            if (!ready()) return;
            tone({ f: 660, dur: 0.12, type: "triangle", vol: 0.14, delay: 0.08 });
            tone({ f: 990, dur: 0.24, type: "triangle", vol: 0.14, delay: 0.2 });
        },
        crtOff() {
            if (!ready()) return;
            tone({ f: 1100, f2: 50, dur: 0.55, type: "sine", vol: 0.16 });
            noise({ dur: 0.18, vol: 0.18, f: 4000, to: 800 });
            tone({ f: 70, dur: 0.06, type: "sine", vol: 0.2, delay: 0.55 });
        },
        arcade() {
            if (!ready()) return;
            [523, 659, 784, 1047, 784, 1047].forEach((f, i) =>
                tone({ f, dur: i === 5 ? 0.22 : 0.08, vol: 0.06, delay: i * 0.09 }));
        }
    };
})();

// ---------- Boot / "initializing" scene ----------
// The inline script in <head> adds .booting and .boot-on (unless reduced motion is on).
// While .booting is set the page's CSS animations are paused, so every entrance animation
// plays after the boot screen has gone. `booted` resolves at that moment.
const root = document.documentElement;
const booted = new Promise((resolve) => {
    const bootEl = document.getElementById("boot");
    if (!bootEl || !root.classList.contains("booting")) {
        root.classList.remove("booting", "boot-on");
        resolve();
        return;
    }

    const log = document.getElementById("boot-log");
    const fill = document.getElementById("boot-fill");
    const pct = document.getElementById("boot-pct");
    const status = document.getElementById("boot-status");
    const STEPS = [
        ["BOOTING PORTFOLIO_OS v1.0", "[ OK ]"],
        ["LOADING CORE MODULES", "[ OK ]"],
        ["MOUNTING SKILLS", "[ OK ]"],
        ["RENDERING PROJECTS", "[ OK ]"],
        ["OPENING CONTACT CHANNEL", "[ OK ]"],
        ["ALL SYSTEMS GO", "[ READY ]"]
    ];
    const FIRST_MS = 250;  // wait before the first line
    const STEP_MS = 340;   // time between lines
    const HOLD_MS = 550;   // pause on 100% before leaving
    const timers = [];
    let done = false;

    const finishBoot = () => {
        if (done) return;
        done = true;
        timers.forEach(clearTimeout);
        window.removeEventListener("keydown", finishBoot);
        bootEl.removeEventListener("click", finishBoot);
        bootEl.classList.add("leaving");                                   // CRT switch-off animation
        sfx.crtOff();
        setTimeout(() => { root.classList.remove("booting"); resolve(); }, 250); // page starts animating in
        setTimeout(() => root.classList.remove("boot-on"), 900);           // overlay fully gone
    };

    const runSequence = () => {
    sfx.bootStart();
    STEPS.forEach(([label, result], i) => {
        timers.push(setTimeout(() => {
            const row = document.createElement("div");
            row.className = "boot-line";
            const text = document.createElement("span");
            text.textContent = "> " + label;
            const res = document.createElement("span");
            res.className = "ok";
            res.textContent = result;
            row.append(text, res);
            log.append(row);
            sfx.bootBeep(i);
            if (i === STEPS.length - 1) sfx.bootReady();

            const p = Math.round(((i + 1) / STEPS.length) * 100);
            fill.style.width = p + "%";
            pct.textContent = p + "%";
            if (i === STEPS.length - 1) status.textContent = "SYSTEM ONLINE";
        }, FIRST_MS + i * STEP_MS));
    });
    timers.push(setTimeout(finishBoot, FIRST_MS + STEPS.length * STEP_MS + HOLD_MS));
    };

    // Click-to-start gate: the first click / key press is what lets the browser play sound.
    // If nobody clicks within GATE_MS the boot runs silently anyway. Set GATE_MS = 0 to skip the gate.
    const GATE_MS = 0;
    const skipEl = bootEl.querySelector(".boot-skip");
    const skipText = skipEl ? skipEl.textContent : "";
    let started = false, gateTimer = 0;
    const begin = () => {
        if (started) return;
        started = true;
        clearTimeout(gateTimer);
        window.removeEventListener("keydown", begin, true);
        window.removeEventListener("pointerdown", begin, true);
        if (skipEl) { skipEl.classList.remove("gate"); skipEl.textContent = skipText; }
        runSequence();
        // attach "skip" a moment later so the click that started the boot doesn't also skip it
        setTimeout(() => {
            if (done) return;
            window.addEventListener("keydown", finishBoot);
            bootEl.addEventListener("click", finishBoot);
        }, 150);
    };
    if (GATE_MS > 0 && sfx.supported && sfx.isEnabled() && !sfx.running()) {
        if (skipEl) { skipEl.textContent = "CLICK OR PRESS ANY KEY TO START (SOUND ON)"; skipEl.classList.add("gate"); }
        status.textContent = "STANDBY";
        window.addEventListener("keydown", begin, true);
        window.addEventListener("pointerdown", begin, true);
        gateTimer = setTimeout(begin, GATE_MS);
    } else {
        begin();
    }
});

const canvas = document.getElementById("binary-bg");
const ctx = canvas.getContext("2d");

const FONT_SIZE = 18;
const FRAME_MS = 50; // higher = slower
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
// smoothed cursor position from the screen centre (-1 to 1). The parallax code at the bottom
// updates it; the 3D carousels read it so they tilt toward the cursor too.
const view = { x: 0, y: 0 };

let columns = 0;
let drops = [];

function resize() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    columns = Math.ceil(canvas.width / FONT_SIZE);
    drops = Array.from({ length: columns }, () => Math.random() * -50);
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
}

function draw() {
    // translucent black layer leaves a fading trail behind each digit
    ctx.fillStyle = "rgba(0, 0, 0, 0.08)";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.font = FONT_SIZE + "px 'Courier New', monospace";

    for (let i = 0; i < columns; i++) {
        const digit = Math.random() < 0.5 ? "0" : "1";
        const x = i * FONT_SIZE;
        const y = drops[i] * FONT_SIZE;

        // bright head, darker red trail
        ctx.fillStyle = "#ff4d4d";
        ctx.fillText(digit, x, y);
        ctx.fillStyle = "#b30000";
        ctx.fillText(Math.random() < 0.5 ? "0" : "1", x, y - FONT_SIZE);

        if (y > canvas.height && Math.random() > 0.975) {
            drops[i] = 0;
        }
        drops[i]++;
    }
}

resize();
window.addEventListener("resize", resize);

if (reduceMotion) {
    for (let i = 0; i < 40; i++) draw(); // static snapshot
} else {
    setInterval(draw, FRAME_MS);
}

// ---------- Typing effect (About description + section subtitles) ----------
// every element with [data-type] types itself out each time its section animates in
const typers = {}; // section id -> list of start functions
if (!reduceMotion) {
    document.querySelectorAll("[data-type]").forEach((el) => {
        const sec = el.closest("section");
        const fullText = el.textContent.trim();
        const TYPE_MS = 55;                               // delay between characters
        const START_DELAY = Number(el.dataset.delay) || 800; // wait for the headings to animate in first
        let typeTimer = null;

        el.style.minHeight = el.offsetHeight + "px"; // no layout jump while typing
        el.setAttribute("aria-label", fullText);
        el.textContent = "";

        const textNode = document.createTextNode("");
        const caret = document.createElement("span");
        caret.className = "typing-caret";
        caret.setAttribute("aria-hidden", "true");
        el.append(textNode, caret);

        const start = () => {
            clearTimeout(typeTimer);
            let i = 0;
            textNode.nodeValue = "";
            const type = () => {
                textNode.nodeValue = fullText.slice(0, ++i);
                if (i < fullText.length) typeTimer = setTimeout(type, TYPE_MS);
            };
            typeTimer = setTimeout(type, START_DELAY);
        };
        (typers[sec.id] = typers[sec.id] || []).push(start);
    });
    // without IntersectionObserver nothing would trigger the typing, so just run it once
    if (!("IntersectionObserver" in window)) booted.then(() => Object.values(typers).flat().forEach((fn) => fn()));
}

// ---------- "In" animations on load, scroll and navigation clicks ----------
if (document.documentElement.classList.contains("anim") && "IntersectionObserver" in window) {
    const sections = document.querySelectorAll("main section");

    const reveal = (sec) => {
        sec.classList.add("in");
        sfx.entrance();
        (typers[sec.id] || []).forEach((fn) => fn());
    };

    // a section animates in when it enters the middle band of the screen,
    // and resets when it leaves, so it plays again every time you come back
    const io = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
            const sec = entry.target;
            if (entry.isIntersecting) {
                if (!sec.classList.contains("in")) reveal(sec);
            } else {
                sec.classList.remove("in");
            }
        });
    }, { rootMargin: "-20% 0px -20% 0px", threshold: 0 });
    // start watching only once the boot screen is gone
    booted.then(() => sections.forEach((sec) => io.observe(sec)));

    // clicking a nav link while you're already there replays that section's animation
    document.querySelectorAll(".navigation-bar a").forEach((link) => {
        link.addEventListener("click", () => {
            const id = link.getAttribute("href").slice(1);
            const target = id ? document.getElementById(id) : document.getElementById("About-me");
            if (target && target.classList.contains("in")) {
                target.classList.remove("in");
                void target.offsetWidth; // force reflow so the animations restart
                reveal(target);
            }
        });
    });
}

// ---------- Contact form ----------
const form = document.getElementById("contact-form");
if (form) {
    const statusEl = document.getElementById("form-status");
    const submitBtn = document.getElementById("submit-btn");
    const PHONE_RE = /^[+()\d][\d\s().-]{5,19}$/;

    function setStatus(text, type) {
        statusEl.textContent = text;
        statusEl.className = "form-status" + (type ? " " + type : "");
    }

    function validate(data) {
        const errors = [];
        if (data.name.length < 2) errors.push("name");
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) errors.push("email");
        if (!PHONE_RE.test(data.phone)) errors.push("phone");
        if (data.message.length < 10) errors.push("message");
        return errors;
    }

    form.addEventListener("submit", async (e) => {
        e.preventDefault();
        form.querySelectorAll(".invalid").forEach((el) => el.classList.remove("invalid"));

        const data = {
            name: form.name.value.trim(),
            email: form.email.value.trim(),
            phone: form.phone.value.trim(),
            message: form.message.value.trim(),
            website: form.website.value // honeypot
        };

        const errors = validate(data);
        if (errors.length) {
            errors.forEach((id) => document.getElementById(id).classList.add("invalid"));
            document.getElementById(errors[0]).focus();
            setStatus("Please check the highlighted fields. The description needs at least 10 characters.", "error");
            return;
        }

        submitBtn.disabled = true;
        setStatus("Sending...", "");
        try {
            const res = await fetch("/api/contact", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(data)
            });
            const result = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(result.error || "Something went wrong.");
            form.reset();
            setStatus("Message sent! I'll get back to you soon.", "success");
        } catch (err) {
            setStatus(err.message || "Could not send your message. Please try again.", "error");
        } finally {
            submitBtn.disabled = false;
        }
    });
}

// ---------- Arcade smiley: every 10 seconds the About screen shows a pixel smiley ----------
const arcadeFace = document.getElementById("arcade-face");
const aboutSection = document.getElementById("About-me");
if (arcadeFace && aboutSection && !reduceMotion) {
    const ARCADE_EVERY_MS = 10000;
    let aboutVisible = true;
    if ("IntersectionObserver" in window) {
        new IntersectionObserver(([entry]) => { aboutVisible = entry.isIntersecting; }, { threshold: 0.2 })
            .observe(aboutSection);
    }
    const playArcade = () => {
        arcadeFace.classList.remove("show");
        void arcadeFace.offsetWidth; // restart the animation
        arcadeFace.classList.add("show");
        sfx.arcade();
    };
    arcadeFace.addEventListener("animationend", (e) => {
        if (e.animationName === "arcade-show") arcadeFace.classList.remove("show");
    });
    // only plays while the About section is on screen, and never overlaps itself
    booted.then(() => setInterval(() => {
        if (aboutVisible && !arcadeFace.classList.contains("show")) playArcade();
    }, ARCADE_EVERY_MS));
}

// ---------- 3D carousels (Skills + Projects) ----------
// Cards sit on a circle in 3D. It spins by itself; drag/swipe, scroll sideways or use the
// arrow keys to spin it yourself. Release and it keeps its momentum, then eases back to auto-spin.
document.querySelectorAll("[data-ring]").forEach((scene) => {
    const ring = scene.querySelector(".ring");
    const items = [...ring.querySelectorAll(".ring-item")];
    const n = items.length;
    const step = 360 / n;
    const AUTO = reduceMotion ? 0 : 14 * (Number(scene.dataset.dir) || 1); // degrees per second
    const DEG_PER_PX = 0.35;
    const TILT = -8; // degrees, so you look at the circle slightly from above

    const floor = document.createElement("div");
    floor.className = "ring-floor";
    ring.prepend(floor);

    let angle = 0, vel = AUTO, snap = null, radius = 0;
    let dragging = false, moved = false, hovered = false, focused = false, visible = true;
    let startX = 0, lastX = 0, lastT = 0, pid = null, suppressClick = false;
    let raf = 0, last = 0;

    ring.querySelectorAll("a").forEach((a) => a.setAttribute("draggable", "false"));
    ring.addEventListener("dragstart", (e) => e.preventDefault());

    function layout() {
        items.forEach((el) => (el.style.height = ""));
        const w = items[0].offsetWidth;
        const h = Math.max(...items.map((el) => el.offsetHeight));
        items.forEach((el) => (el.style.height = h + "px"));
        radius = Math.round((w / 2) / Math.tan(Math.PI / n) + w * 0.25);
        items.forEach((el, i) => {
            el.style.transform = `translate(-50%, -50%) rotateY(${i * step}deg) translateZ(${radius}px)`;
        });
        floor.style.width = floor.style.height = radius * 2 + "px";
        floor.style.transform = `translate(-50%, -50%) translateY(${h / 2 + 26}px) rotateX(90deg)`;
        scene.style.height = h + 150 + "px";
        render();
    }

    function render() {
        ring.style.transform = `translateZ(${-radius}px) rotateX(${TILT - view.y * 6}deg) rotateY(${angle + view.x * 6}deg)`;
        items.forEach((el, i) => {
            const depth = Math.cos(((i * step + angle) * Math.PI) / 180); // 1 = front, -1 = back
            el.style.opacity = (0.2 + 0.8 * Math.pow((depth + 1) / 2, 1.6)).toFixed(3);
            el.style.pointerEvents = depth > 0.1 ? "auto" : "none";
        });
    }

    function tick(t) {
        const dt = Math.min(0.05, (t - last) / 1000 || 0.016);
        last = t;
        let idle = false;
        if (!dragging) {
            if (snap !== null) {
                angle += (snap - angle) * (1 - Math.exp(-dt * 9));
                vel = 0;
                if (Math.abs(snap - angle) < 0.05) { angle = snap; snap = null; }
            } else {
                const target = hovered || focused ? 0 : AUTO;
                vel += (target - vel) * (1 - Math.exp(-dt * 2.2));
                angle += vel * dt;
                idle = target === 0 && Math.abs(vel) < 0.01;
            }
        }
        render();
        raf = visible && !idle ? requestAnimationFrame(tick) : 0;
    }
    function wake() {
        if (!raf && visible) { last = performance.now(); raf = requestAnimationFrame(tick); }
    }

    scene.addEventListener("pointerdown", (e) => {
        if (e.pointerType === "mouse" && e.button !== 0) return;
        dragging = true; moved = false; snap = null; vel = 0;
        pid = e.pointerId; startX = lastX = e.clientX; lastT = e.timeStamp;
        wake();
    });
    scene.addEventListener("pointermove", (e) => {
        if (!dragging || e.pointerId !== pid) return;
        if (!moved) {
            if (Math.abs(e.clientX - startX) < 6) return;
            moved = true;
            scene.classList.add("grabbing");
            try { scene.setPointerCapture(pid); } catch (_) {}
        }
        const d = (e.clientX - lastX) * DEG_PER_PX;
        const dtm = Math.max(1, e.timeStamp - lastT);
        angle += d;
        vel = Math.max(-700, Math.min(700, vel * 0.5 + (d / dtm) * 1000 * 0.5));
        lastX = e.clientX; lastT = e.timeStamp;
    });
    const endDrag = (e) => {
        if (!dragging || e.pointerId !== pid) return;
        dragging = false;
        scene.classList.remove("grabbing");
        if (moved) {
            suppressClick = true;                       // a drag must not open the project link
            setTimeout(() => (suppressClick = false), 60);
            if (e.timeStamp - lastT > 80) vel = 0;      // stopped before letting go: no fling
        }
        wake();
    };
    scene.addEventListener("pointerup", endDrag);
    scene.addEventListener("pointercancel", endDrag);
    scene.addEventListener("click", (e) => {
        if (suppressClick) { e.preventDefault(); e.stopPropagation(); }
    }, true);

    scene.addEventListener("pointerover", (e) => {
        hovered = e.pointerType === "mouse" && !!e.target.closest(".ring-item"); // hold still over a card so it can be clicked
        wake();
    });
    scene.addEventListener("pointerleave", () => { hovered = false; wake(); });

    scene.addEventListener("wheel", (e) => {
        if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
            e.preventDefault();
            angle += e.deltaX * 0.2; vel = 0; snap = null; wake();
        }
    }, { passive: false });

    scene.addEventListener("keydown", (e) => {
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
        e.preventDefault();
        snap = Math.round(angle / step) * step + (e.key === "ArrowRight" ? step : -step);
        wake();
    });
    scene.addEventListener("focusin", (e) => {
        focused = true;
        const item = e.target.closest(".ring-item");   // tabbing to a card turns it to the front
        if (item) {
            const base = -items.indexOf(item) * step;
            snap = base + Math.round((angle - base) / 360) * 360;
        }
        wake();
    });
    scene.addEventListener("focusout", () => { focused = false; wake(); });
    scene.addEventListener("viewchange", wake); // cursor moved: redraw with the new tilt

    if ("IntersectionObserver" in window) {
        new IntersectionObserver(([en]) => { visible = en.isIntersecting; if (visible) wake(); }).observe(scene);
    }
    window.addEventListener("resize", layout);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(layout);
    layout();
    wake();
});

// ---------- Navigation: highlight the link of the section you're in ----------
if ("IntersectionObserver" in window) {
    const navLinks = [...document.querySelectorAll(".navigation-link a")];
    const spy = new IntersectionObserver((entries) => {
        entries.forEach((en) => {
            if (!en.isIntersecting) return;
            navLinks.forEach((a) => a.classList.toggle("active", a.getAttribute("href") === "#" + en.target.id));
        });
    }, { rootMargin: "-40% 0px -50% 0px", threshold: 0 });
    document.querySelectorAll("main section").forEach((s) => spy.observe(s));
}

// ---------- Mouse parallax: the view shifts and tilts toward the cursor ----------
// Background drifts the opposite way, the About card tilts in 3D, the photo and text slide
// at different depths, the carousels lean, and social icons get pulled to the cursor.
// Only on devices with a real mouse, and never for reduced-motion users.
(() => {
    if (reduceMotion || !window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;

    const BG_SHIFT = 20;     // px the background drifts
    const CARD_TILT = 4;     // degrees the About card tilts
    const PHOTO_SHIFT = 12;  // px the photo moves (toward the cursor)
    const TEXT_SHIFT = 7;    // px the text moves (away from the cursor)
    const PULL = 0.35;       // how strongly the social icons are pulled (0 to 1)
    const SMOOTH = 0.08;     // lower = slower, floatier

    const card = document.querySelector(".about-card");
    const photo = document.querySelector(".about-photo-wrap");
    const text = document.querySelector(".about-text");
    const scenes = [...document.querySelectorAll("[data-ring]")];
    const pulled = [...document.querySelectorAll(".socials a")].map((el) => ({ el, x: 0, y: 0 }));

    const mouse = { x: innerWidth / 2, y: innerHeight / 2, inside: false };
    const goal = { x: 0, y: 0 };
    let raf = 0;

    function frame() {
        view.x += (goal.x - view.x) * SMOOTH;
        view.y += (goal.y - view.y) * SMOOTH;
        let busy = Math.abs(goal.x - view.x) > 0.001 || Math.abs(goal.y - view.y) > 0.001;

        canvas.style.transform = `translate3d(${-view.x * BG_SHIFT}px, ${-view.y * BG_SHIFT}px, 0) scale(1.06)`;
        if (card) card.style.transform = `perspective(1400px) rotateY(${view.x * CARD_TILT}deg) rotateX(${-view.y * CARD_TILT}deg)`;
        if (photo) photo.style.transform = `translate(${view.x * PHOTO_SHIFT}px, ${view.y * PHOTO_SHIFT}px)`;
        if (text) text.style.transform = `translate(${-view.x * TEXT_SHIFT}px, ${-view.y * TEXT_SHIFT}px)`;
        scenes.forEach((s) => s.dispatchEvent(new Event("viewchange")));

        pulled.forEach((m) => {
            let tx = 0, ty = 0;
            if (mouse.inside) {
                const r = m.el.getBoundingClientRect();
                const cx = r.left + r.width / 2 - m.x;   // centre without the current pull
                const cy = r.top + r.height / 2 - m.y;
                const dx = mouse.x - cx, dy = mouse.y - cy;
                const dist = Math.hypot(dx, dy);
                const reach = Math.max(r.width, r.height) + 50;
                if (dist < reach) {
                    const k = 1 - dist / reach;
                    tx = dx * PULL * k * 1.6;
                    ty = dy * PULL * k * 1.6;
                }
            }
            m.x += (tx - m.x) * 0.2;
            m.y += (ty - m.y) * 0.2;
            if (Math.abs(tx - m.x) > 0.05 || Math.abs(ty - m.y) > 0.05) busy = true;
            m.el.style.translate = `${m.x.toFixed(2)}px ${m.y.toFixed(2)}px`;
        });

        raf = busy ? requestAnimationFrame(frame) : 0;
    }
    const wake = () => { if (!raf) raf = requestAnimationFrame(frame); };

    window.addEventListener("pointermove", (e) => {
        if (e.pointerType !== "mouse") return;
        mouse.x = e.clientX; mouse.y = e.clientY; mouse.inside = true;
        goal.x = (e.clientX / innerWidth - 0.5) * 2;
        goal.y = (e.clientY / innerHeight - 0.5) * 2;
        wake();
    }, { passive: true });
    // cursor leaves the window: everything eases back to centre
    document.documentElement.addEventListener("mouseleave", () => {
        mouse.inside = false; goal.x = 0; goal.y = 0; wake();
    });
    window.addEventListener("scroll", () => { if (mouse.inside) wake(); }, { passive: true });
})();

// ---------- Hover glitch sounds ----------
// Every piece of text that glitches on hover crackles with it: once when the cursor lands on it,
// then again every 0.5s (one glitch cycle) for as long as the cursor stays there.
(() => {
    if (reduceMotion) return; // no glitch animation, so no glitch sound
    const GLITCH_SEL = [
        ".about-text h1", ".about-role", ".about-description", ".navigation-bar .My-Portfolio",
        ".navigation-link a", ".section-head h1", ".section-sub", ".project-card h2", ".project-card p",
        ".project-tag", ".project-link", ".field label", ".form-status", ".skill-card h2",
        ".skill-card p", ".about-photo-wrap"
    ].join(",");
    let active = null, timer = 0;
    const stop = () => { clearInterval(timer); timer = 0; active = null; };

    document.addEventListener("pointerover", (e) => {
        if (e.pointerType !== "mouse" || !e.target.closest) return;
        const card = e.target.closest(".project-card");
        const from = e.relatedTarget && e.relatedTarget.closest ? e.relatedTarget : null;
        if (card && !(from && from.closest(".project-card") === card)) sfx.zap();

        const el = e.target.closest(GLITCH_SEL);
        if (el === active) return;
        stop();
        if (!el) return;
        active = el;
        sfx.glitch(1);
        timer = setInterval(() => {
            if (!active || !active.matches(":hover")) { stop(); return; }
            sfx.glitch(0.5);
        }, 500);
    });
    document.documentElement.addEventListener("mouseleave", stop);
})();

// ---------- Sound on / off button ----------
(() => {
    const btn = document.getElementById("sound-toggle");
    if (!btn) return;
    if (!sfx.supported) { btn.hidden = true; return; }
    const paint = () => {
        const on = sfx.isEnabled();
        btn.setAttribute("aria-pressed", String(on));
        btn.textContent = on ? "SOUND: ON" : "SOUND: OFF";
    };
    btn.addEventListener("click", () => {
        sfx.setEnabled(!sfx.isEnabled());
        paint();
        sfx.glitch(1);
    });
    paint();
})();
