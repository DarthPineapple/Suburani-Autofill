// content_script.js
// Runs on the Suburani page and notifies the background service worker.

(function () {
    'use strict';

    console.log('Suburani content script running');

    // Notify background that the page has loaded
    chrome.runtime.sendMessage({ from: 'content_script', event: 'page_loaded', url: location.href }, (resp) => {
        if (resp && resp.ack) console.log('Background acknowledged content script message');
    });

    // Safe helpers and DOM guards
    // Map source -> array of translations
    const completeDict = {};

    // Try to load saved dictionary from storage (key: suburaniDict)
    try {
        chrome.storage.local.get(['suburaniDict'], (res) => {
            if (res && res.suburaniDict) {
                const stored = res.suburaniDict;
                let count = 0;
                for (const k in stored) {
                    if (!Object.prototype.hasOwnProperty.call(stored, k)) continue;
                    const v = stored[k];
                    // normalize to array
                    completeDict[k] = Array.isArray(v) ? v.slice() : [v];
                    count++;
                }
                console.log('Loaded dictionary from storage, entries:', count);
            }
        });
    } catch (e) {
        console.warn('Could not load dictionary from storage', e);
    }

    function getDict() {
        // Merge page entries into storage (do not delete existing stored definitions)
        const entries = document.getElementsByClassName('scoretr');
        console.log('Dictionary entries found on page:', entries.length);

        // Fetch latest stored dictionary, merge, then save
        try {
            chrome.storage.local.get(['suburaniDict'], (res) => {
                const stored = res && res.suburaniDict ? res.suburaniDict : {};

                // normalize stored values to arrays
                for (const k in stored) {
                    if (!Object.prototype.hasOwnProperty.call(stored, k)) continue;
                    if (!Array.isArray(stored[k])) stored[k] = [stored[k]];
                }

                let newCount = 0;

                for (let i = 0; i < entries.length; i++) {
                    const latEl = entries[i].getElementsByClassName('lattxt')[0];
                    const engEl = entries[i].getElementsByClassName('engtxt')[0];
                    if (!latEl || !engEl) continue;
                    const lat = latEl.innerHTML.trim();
                    const eng = engEl.innerHTML.trim();

                    if (!stored[lat]) stored[lat] = [];
                    if (!stored[lat].includes(eng)) {
                        stored[lat].push(eng);
                        newCount++;
                    }
                }

                // Update in-memory map to reflect merged storage
                for (const k in stored) {
                    if (!Object.prototype.hasOwnProperty.call(stored, k)) continue;
                    completeDict[k] = Array.isArray(stored[k]) ? stored[k].slice() : [stored[k]];
                }

                // persist merged dictionary
                chrome.storage.local.set({ suburaniDict: stored }, () => {
                    console.log('Merged dictionary saved to storage. New translations added:', newCount, 'Total entries:', Object.keys(stored).length);
                });
            });
        } catch (e) {
            console.warn('Could not merge/save dictionary to storage', e);
        }
    }

    function getTexts(b1, b2, b3) {
        if (!b1 || !b2 || !b3) return [];
        const t1 = b1.innerText.substring(2).trim();
        const t2 = b2.innerText.substring(2).trim();
        const t3 = b3.innerText.substring(2).trim();
        return [t1, t2, t3];
    }

    function setTextInInputField(text, inputField, enterBtn, nextBtn, options = {}) {
        if (!inputField) return;
        const { clickEnter = true, clickNext = true, enterDelay = 100, nextDelay = 150 } = options;
        inputField.value = text;
        // dispatch input event so frameworks/react detect change
        inputField.dispatchEvent(new Event('input', { bubbles: true }));
        if (clickEnter && enterBtn) setTimeout(() => enterBtn.click(), enterDelay);
        if (clickNext && nextBtn) setTimeout(() => nextBtn.click(), nextDelay);
    }

    // Try multiple text translations sequentially until next button becomes visible (indicates success)
    async function tryTextAnswers(translations, inputField, enterBtn, nextBtn) {
        if (!translations || translations.length === 0) return false;
        for (let i = 0; i < translations.length; i++) {
            const t = translations[i];
            console.log('Trying text translation:', t);
            setTextInInputField(t, inputField, enterBtn, null, { clickEnter: true, clickNext: false });
            // wait for page to process (adjustable)
            await new Promise((r) => setTimeout(r, 700));
            // if nextBtn exists and is visible, assume success
            if (nextBtn && nextBtn.offsetParent !== null) {
                try {
                    nextBtn.click();
                } catch (e) {
                    /* ignore */
                }
                return true;
            }
        }
        return false;
    }

    // Grab commonly used elements (guarded)
    const b1 = document.getElementById('altern1');
    const b2 = document.getElementById('altern2');
    const b3 = document.getElementById('altern3');
    const inputField = document.getElementById('typeans');
    const enterBtn = document.getElementById('checkbtn');
    const nextBtn = document.getElementById('nextq2');
    const textQuestionEl = document.getElementsByClassName('multiq')[0];
    const mcQuestion = document.getElementById('qtyp');

    if (textQuestionEl) console.log('Question:', textQuestionEl.innerText);

    // UI Buttons (non-intrusive)
    function createFloatingButton(text, topPx) {
        const btn = document.createElement('button');
        btn.innerText = text;
        btn.style.position = 'fixed';
        btn.style.top = topPx + 'px';
        btn.style.right = '10px';
        btn.style.zIndex = 1000;
        document.body.appendChild(btn);
        return btn;
    }

    const autoFill = createFloatingButton('Auto-Fill', 50);
    const getDictButton = createFloatingButton('Get Dictionary', 80);
    const autoFillToggle = createFloatingButton('Auto-Fill Loop: OFF', 110);

    getDictButton.addEventListener('click', () => {
        getDict();
        console.log('Dictionary built, entries:', Object.keys(completeDict).length);
        console.log(completeDict);
    });

    // performAutoFill is reusable for single-run or loop-run
    async function performAutoFill() {
        // Determine visibility of #multi and #typein
        const multiEl = document.getElementById('multi');
        const typeinEl = document.getElementById('typein');
        const multiVisible = (function () {
            if (!multiEl) return false;
            const style = window.getComputedStyle(multiEl);
            return style && style.display !== 'none';
        })();
        const typeinVisible = (function () {
            if (!typeinEl) return false;
            const style = window.getComputedStyle(typeinEl);
            return style && style.display !== 'none';
        })();

        if (multiVisible) {
            // Multiple choice flow
            if (!textQuestionEl) return;
            const questionText = textQuestionEl.innerText.trim();
            const texts = getTexts(b1, b2, b3);
            const answers = completeDict[questionText] || [];
            if (!answers.length) {
                console.log('Answer not found in dictionary');
                return;
            }
            // For each stored translation, test against the button texts
            for (let ai = 0; ai < answers.length; ai++) {
                const answer = answers[ai];
                for (let i = 0; i < texts.length; i++) {
                    if (texts[i] === answer) {
                        const btn = [b1, b2, b3][i];
                        if (btn) {
                            btn.click();
                            return;
                        }
                    }
                }
            }
            console.log('None of the translations matched any button text');
        } else if (typeinVisible) {
            // Text input flow
            if (!mcQuestion || !inputField) return;
            const questionText = mcQuestion.innerText.trim();
            const answers = completeDict[questionText] || [];
            if (!answers.length) return;
            if (answers.length === 1) {
                setTextInInputField(answers[0], inputField, enterBtn, nextBtn);
            } else {
                // try all translations sequentially until one advances the UI
                const succeeded = await tryTextAnswers(answers, inputField, enterBtn, nextBtn);
                if (!succeeded) console.log('Tried all translations but none advanced the UI');
            }
        } else {
            // Neither multi nor typein visible — prefer clicking #nextq1, then fallback to #nextq2
            const next1 = document.getElementById('nextq1');
            if (next1) {
                try {
                    next1.click();
                    console.log('Neither #multi nor #typein visible — clicked #nextq1');
                } catch (e) {
                    console.warn('Could not click #nextq1', e);
                }
            } else if (nextBtn) {
                try {
                    nextBtn.click();
                    console.log('Neither #multi nor #typein visible — clicked #nextq2');
                } catch (e) {
                    console.warn('Could not click next button (#nextq2)', e);
                }
            } else {
                console.log('No actionable UI elements found: #multi and #typein hidden and next buttons missing');
            }
        }
    }

    // single-click behavior
    autoFill.addEventListener('click', () => {
        performAutoFill().catch((e) => console.error('performAutoFill error', e));
    });

    // Auto-Fill Loop toggle implementation
    let afLoopActive = false;
    let afLoopTimer = null;

    function startAutoFillLoop() {
        if (afLoopActive) return;
        afLoopActive = true;
        autoFillToggle.innerText = 'Auto-Fill Loop: ON';

        async function loop() {
            if (!afLoopActive) return;
            try {
                await performAutoFill();
            } catch (e) {
                console.error('Auto-fill loop error', e);
            }

            if (!afLoopActive) return;
            // fixed interval of 1000ms between attempts
            afLoopTimer = setTimeout(loop, 1000);
        }

        loop();
    }

    function stopAutoFillLoop() {
        afLoopActive = false;
        if (afLoopTimer) {
            clearTimeout(afLoopTimer);
            afLoopTimer = null;
        }
        autoFillToggle.innerText = 'Auto-Fill Loop: OFF';
    }

    autoFillToggle.addEventListener('click', () => {
        if (afLoopActive) stopAutoFillLoop();
        else startAutoFillLoop();
    });

})();