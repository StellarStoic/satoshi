// How tall to make the Lucky Sats frame.
//
// lottery.html embeds https://playtdt.com/widget/LUCKYSATS in an iframe. That widget is another origin, so
// the page cannot read its content, cannot restyle its scrollbar and cannot ask it how tall it is — and the
// widget's own stylesheet puts a thin styled scrollbar on its selected-numbers box. Once the widget's
// content grows past the height the frame was given, the frame pins a second, native scrollbar beside that
// styled one and the reader sees two sliders.
//
// The measurements below come from loading the widget itself in a Tor-backed headless Chrome at each width
// with a fixed viewport, letting it finish its API calls, and reading document.documentElement.scrollHeight
// (scripts/measure_luckysats_widget.py). The old frame was 950px, which the widget has outgrown everywhere:
//
//     frame width   320   360   390   414   480   600  …  1280
//     content       1282  1248  1234  1190  1131  1096  …  1096
//
// Content height falls as the frame widens and stops changing at 600px, so the safe direction is to take the
// **largest measured width that is still narrower** than the real frame — narrower frames need more height,
// never less. A frame the size of a stranger's phone is therefore never clipped, which is the failure that
// matters; a little slack at the bottom is cheaper than a scrollbar.
//
// If the widget ever reports its own height over postMessage, that wins: see reportedHeightFromMessage.

export const MEASURED = [
    { width: 320, height: 1282 },
    { width: 360, height: 1248 },
    { width: 390, height: 1234 },
    { width: 414, height: 1190 },
    { width: 480, height: 1131 },
    { width: 600, height: 1096 },
    { width: 720, height: 1096 },
    { width: 768, height: 1096 },
    { width: 900, height: 1096 },
    { width: 1000, height: 1096 },
    { width: 1280, height: 1096 },
];

// Slack for font metrics and rounding. The measurements are of the real widget, but a reader's browser may
// lay text out a line differently and one line is worth ~18px on this widget.
export const MARGIN = 24;

// Below the narrowest measurement the widget keeps growing roughly a pixel per pixel narrower.
const GROWTH_PER_PX = 1;

export function frameHeightForWidth(width) {
    const w = Number(width);
    if (!Number.isFinite(w) || w <= 0) return MEASURED[0].height + MARGIN;
    let best = null;
    for (const entry of MEASURED) {
        if (entry.width <= w && (!best || entry.width > best.width)) best = entry;
    }
    if (best) return best.height + MARGIN;
    const narrowest = MEASURED[0];
    return narrowest.height + Math.ceil((narrowest.width - w) * GROWTH_PER_PX) + MARGIN;
}

/**
 * A height the widget itself sent, if it ever does. Only messages from the widget's own origin count, and
 * only a sane number: a stray postMessage must not be able to resize the page's own frame to nonsense.
 */
export function reportedHeightFromMessage(data, origin, { allowedOrigin = 'https://playtdt.com', max = 4000 } = {}) {
    if (origin !== allowedOrigin) return null;
    let payload = data;
    if (typeof payload === 'string') {
        try { payload = JSON.parse(payload); } catch { return null; }
    }
    if (!payload || typeof payload !== 'object') return null;
    const raw = payload.height ?? payload.widgetHeight ?? null;
    const height = Number(raw);
    if (!Number.isFinite(height) || height < 400 || height > max) return null;
    return Math.ceil(height);
}

/**
 * Sizes the frame and keeps it sized: once on load, again on resize, and again whenever the widget reports a
 * height of its own. Returns a function that removes the listeners.
 */
export function mountLotteryFrame(iframe, { win } = {}) {
    const view = win || (typeof window !== 'undefined' ? window : null);
    if (!iframe || !view || typeof view.addEventListener !== 'function') return () => {};

    let reported = null;
    const apply = () => {
        const width = iframe.clientWidth || view.innerWidth || MEASURED[0].width;
        const height = reported ?? frameHeightForWidth(width);
        iframe.style.height = `${height}px`;
    };

    let timer = null;
    const onResize = () => {
        reported = null;                            // a report belongs to one width
        clearTimeout(timer);
        timer = setTimeout(apply, 150);
    };
    const onMessage = (event) => {
        const height = reportedHeightFromMessage(event.data, event.origin);
        if (height === null) return;
        reported = height;
        apply();
    };

    apply();
    view.addEventListener('resize', onResize);
    view.addEventListener('message', onMessage);

    return () => {
        clearTimeout(timer);
        view.removeEventListener('resize', onResize);
        view.removeEventListener('message', onMessage);
    };
}

// The page only has to load this module: a module script runs after the document is parsed, so the frame is
// there. Guarded so a test can import the functions without a DOM.
if (typeof document !== 'undefined' && !globalThis.__LOTTERY_FRAME_NO_AUTOMOUNT) {
    const frame = document.getElementById('lotteryWidget');
    if (frame) mountLotteryFrame(frame);
}
