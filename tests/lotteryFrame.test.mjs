// The lottery frame's height. The rule that matters is the direction: content height grows as the frame
// narrows, so the chosen measurement must come from a frame that is no wider than the reader's, and the
// height must never be the one below.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
    MEASURED, MARGIN, frameHeightForWidth, reportedHeightFromMessage, mountLotteryFrame,
} from '../lotteryFrame.mjs';

test('the old 950px frame is smaller than the widget at every measured width', () => {
    for (const { width, height } of MEASURED) {
        assert.ok(height > 950, `the widget is ${height}px tall at ${width}px — 950 clips it`);
    }
});

test('the chosen height comes from a frame no wider than the real one', () => {
    // a 358px frame is narrower than the 360px measurement, so the 320px answer is the safe one
    assert.equal(frameHeightForWidth(358), MEASURED[0].height + MARGIN);
    assert.equal(frameHeightForWidth(390), MEASURED[2].height + MARGIN);
    assert.equal(frameHeightForWidth(414), MEASURED[3].height + MARGIN);
});

test('a frame between two measurements gets the narrower one, never the wider', () => {
    for (let width = 330; width <= 1280; width += 7) {
        const height = frameHeightForWidth(width);
        const floor = [...MEASURED].reverse().find(entry => entry.width <= width);
        if (!floor) continue;
        assert.equal(height, floor.height + MARGIN, `width ${width}`);
    }
});

test('every width at or above 600 gets the same floor, because the widget stops changing there', () => {
    const heights = [600, 640, 700, 768, 820, 1000, 1280, 1600].map(frameHeightForWidth);
    assert.deepEqual(new Set(heights), new Set([1096 + MARGIN]));
});

test('a phone narrower than the narrowest measurement still gets room, and more of it', () => {
    const at320 = frameHeightForWidth(320);
    const at300 = frameHeightForWidth(300);
    const at280 = frameHeightForWidth(280);
    assert.ok(at300 > at320, 'a narrower frame needs more height');
    assert.ok(at280 > at300);
    assert.equal(at300, MEASURED[0].height + 20 + MARGIN);
});

test('a nonsense width falls back to the widest case instead of producing NaN', () => {
    for (const bad of [0, -1, null, undefined, NaN, 'wide']) {
        const height = frameHeightForWidth(bad);
        assert.ok(Number.isFinite(height) && height >= MEASURED[0].height, String(bad));
    }
});

test('the height never shrinks below the widget inside a phone-width frame', () => {
    for (let width = 280; width <= 1280; width += 3) {
        assert.ok(frameHeightForWidth(width) > 950, `width ${width}`);
    }
});

test('only the widget\'s own origin can report a height', () => {
    assert.equal(reportedHeightFromMessage({ height: 1234 }, 'https://evil.example'), null);
    assert.equal(reportedHeightFromMessage({ height: 1234 }, 'https://playtdt.com'), 1234);
    assert.equal(reportedHeightFromMessage('{"height":1300}', 'https://playtdt.com'), 1300);
    assert.equal(reportedHeightFromMessage({ height: 20 }, 'https://playtdt.com'), null, 'too small to be the widget');
    assert.equal(reportedHeightFromMessage({ height: 99999 }, 'https://playtdt.com'), null, 'too large to trust');
    assert.equal(reportedHeightFromMessage('not json', 'https://playtdt.com'), null);
    assert.equal(reportedHeightFromMessage(null, 'https://playtdt.com'), null);
});

test('mounting sizes the frame, follows a resize, and takes a reported height', async () => {
    const listeners = {};
    const view = {
        innerWidth: 390,
        addEventListener: (name, fn) => { listeners[name] = fn; },
        removeEventListener: (name) => { delete listeners[name]; },
    };
    const iframe = { clientWidth: 390, style: {} };
    const stop = mountLotteryFrame(iframe, { win: view });
    assert.equal(iframe.style.height, `${MEASURED[2].height + MARGIN}px`);

    iframe.clientWidth = 1280;
    listeners.resize();
    await new Promise(r => setTimeout(r, 200));
    assert.equal(iframe.style.height, `${1096 + MARGIN}px`);

    listeners.message({ data: { height: 1500 }, origin: 'https://playtdt.com' });
    assert.equal(iframe.style.height, '1500px');
    listeners.message({ data: { height: 1500 }, origin: 'https://example.com' });
    assert.equal(iframe.style.height, '1500px', 'a foreign origin is ignored');

    stop();
    assert.equal(listeners.resize, undefined);
    assert.equal(listeners.message, undefined);
});
