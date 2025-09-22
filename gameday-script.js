// QuantZ GameDay 1 - Core utilities and Arbitrage Hunter game

const MATH_CONSTANTS = { PI: Math.PI, E: Math.E, SQRT_2PI: Math.sqrt(2 * Math.PI) };

class MathUtils {
    static normalCDF(x) {
        const a1 = 0.254829592, a2 = -0.284496736, a3 = 1.421413741, a4 = -1.453152027, a5 = 1.061405429, p = 0.3275911;
        const sign = x < 0 ? -1 : 1; x = Math.abs(x) / Math.sqrt(2.0);
        const t = 1.0 / (1.0 + p * x);
        const y = 1.0 - (((((a5 * t + a4) * t) + a3) * t + a2) * t + a1) * t * Math.exp(-x * x);
        return 0.5 * (1.0 + sign * y);
    }
    static normalPDF(x) { return Math.exp(-0.5 * x * x) / MATH_CONSTANTS.SQRT_2PI; }
    static randomNormal(mean = 0, std = 1) {
        let u = 0, v = 0; while (u === 0) u = Math.random(); while (v === 0) v = Math.random();
        const z = Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v); return z * std + mean;
    }
    static blackScholes(S, K, T, r, sigma, optionType = 'call') {
        const d1 = (Math.log(S / K) + (r + 0.5 * sigma * sigma) * T) / (sigma * Math.sqrt(T));
        const d2 = d1 - sigma * Math.sqrt(T);
        if (optionType === 'call') return S * this.normalCDF(d1) - K * Math.exp(-r * T) * this.normalCDF(d2);
        return K * Math.exp(-r * T) * this.normalCDF(-d2) - S * this.normalCDF(-d1);
    }
    static calculateGreeks(S, K, T, r, sigma) {
        const d1 = (Math.log(S / K) + (r + 0.5 * sigma * sigma) * T) / (sigma * Math.sqrt(T));
        const d2 = d1 - sigma * Math.sqrt(T);
        return {
            delta: this.normalCDF(d1),
            gamma: this.normalPDF(d1) / (S * sigma * Math.sqrt(T)),
            theta: -(S * this.normalPDF(d1) * sigma) / (2 * Math.sqrt(T)) - r * K * Math.exp(-r * T) * this.normalCDF(d2),
            vega: S * this.normalPDF(d1) * Math.sqrt(T)
        };
    }
}

// Arbitrage Hunter Game Engine
const ArbitrageHunter = (() => {
    let round = 1, score = 0, timer = null, remaining = 30.0, active = false, scenario = null;
    let lives = 3, streak = 0;
    const TOTAL_ROUNDS = 10;

    function randomScenario() {
        // Two equivalent assets on Venue A and B with FX and fees
        const base = 80 + Math.random() * 40; // $80-$120
        const fx = 0.8 + Math.random() * 0.4; // 0.8 - 1.2
        const basis = (Math.random() - 0.5) * 0.06; // +/- 3%
        const aPrice = parseFloat((base * (1 + (Math.random()-0.5)*0.02)).toFixed(4));
        const bPriceLocal = parseFloat((base * (1 + basis)).toFixed(4));
        const fxQuote = parseFloat(fx.toFixed(4));
        const qty = [10, 25, 50, 100][Math.floor(Math.random()*4)];
        return { aPrice, bPriceLocal, fxQuote, qty };
    }

    function describeScenario(s) {
        return `Venue A quotes Asset X at $${s.aPrice.toFixed(4)}.\n` +
               `Venue B quotes an economically identical Asset X at ${s.bPriceLocal.toFixed(4)} in LCY.\n` +
               `FX (LCY→USD) = ${s.fxQuote.toFixed(4)}. Lot size = ${s.qty} units.`;
    }

    function computeArb(s, feePerLeg, slippageBps) {
        const slippage = slippageBps / 10000;
        const bUsd = s.bPriceLocal * s.fxQuote * (1 + slippage);
        const aUsd = s.aPrice;
        // Strategy 1: Buy on B (converted) sell on A
        const gross1 = (aUsd - bUsd) * s.qty;
        // Strategy 2: Buy on A sell on B (reverse)
        const bUsdSell = s.bPriceLocal * s.fxQuote * (1 - slippage);
        const gross2 = (bUsdSell - aUsd) * s.qty;
        // Two legs per strategy (buy+sell)
        const net1 = gross1 - 2 * feePerLeg;
        const net2 = gross2 - 2 * feePerLeg;
        const best = net1 > net2 ? { net: net1, dir: 'Buy B (LCY), sell A (USD)' } : { net: net2, dir: 'Buy A (USD), sell B (LCY)' };
        return best;
    }

    function updateHUD() {
        document.getElementById('arb-round').textContent = String(round);
        document.getElementById('arb-score').textContent = String(score);
        document.getElementById('arb-timer').textContent = remaining.toFixed(1);
        const livesEl = document.getElementById('arb-lives'); if (livesEl) livesEl.textContent = String(lives);
        const streakEl = document.getElementById('arb-streak'); if (streakEl) streakEl.textContent = String(streak);
        const best = Number(localStorage.getItem('qz_arb_best') || '0');
        document.getElementById('arb-best').textContent = `${best}`;
        document.getElementById('lb-arb-best').textContent = `${best}`;
    }

    function tick() {
        remaining = Math.max(0, remaining - 0.1);
        document.getElementById('arb-timer').textContent = remaining.toFixed(1);
        if (remaining <= 0) {
            endRound(false, '⏰ Time up!');
        } else {
            timer = setTimeout(tick, 100);
        }
    }

    function startRound() {
        scenario = randomScenario();
        document.getElementById('arb-scenario').textContent = describeScenario(scenario);
        remaining = 30.0; active = true; clearTimeout(timer); timer = setTimeout(tick, 100);
        document.getElementById('arb-feedback').innerHTML = '';
        document.getElementById('arb-next').disabled = true;
    }

    function endRound(correct, message) {
        clearTimeout(timer); active = false;
        const fb = document.getElementById('arb-feedback');
        fb.innerHTML = `<div>${message}</div>`;
        const disableNext = round >= TOTAL_ROUNDS || lives <= 0;
        document.getElementById('arb-next').disabled = disableNext;
        if (disableNext) {
            const best = Number(localStorage.getItem('qz_arb_best') || '0');
            if (score > best) localStorage.setItem('qz_arb_best', String(score));
            updateHUD();
        }
    }

    function scoreDelta(timeSec) {
        // Faster is better: base 100 per correct + time bonus up to 50
        const base = 100;
        const bonus = Math.max(0, Math.min(50, Math.floor((timeSec/30)*50)));
        return base + bonus;
    }

    return {
        init() {
            updateHUD();
            document.querySelectorAll('.go-to').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    const t = e.currentTarget.getAttribute('data-target');
                    if (t) document.querySelector(t).scrollIntoView({ behavior: 'smooth' });
                });
            });
            document.getElementById('arb-start').addEventListener('click', () => {
                round = 1; score = 0; lives = 3; streak = 0; updateHUD(); startRound();
            });
            document.getElementById('arb-next').addEventListener('click', () => {
                if (round < TOTAL_ROUNDS) { round += 1; updateHUD(); startRound(); }
            });
            document.getElementById('arb-reset').addEventListener('click', () => {
                clearTimeout(timer); round = 1; score = 0; remaining = 30.0; lives = 3; streak = 0; active = false; updateHUD();
                document.getElementById('arb-scenario').innerHTML = '';
                document.getElementById('arb-feedback').innerHTML = '';
                document.getElementById('arb-next').disabled = true;
            });
            document.getElementById('btn-no-arb').addEventListener('click', () => {
                if (!active) return;
                const threshold = Number(document.getElementById('arb-threshold').value || '0.01');
                const fee = Number(document.getElementById('arb-fee').value || '0.02');
                const slip = Number(document.getElementById('arb-slippage').value || '2');
                const best = computeArb(scenario, fee, slip);
                if (best.net <= threshold) {
                    const gained = Math.floor(scoreDelta(remaining) * (1 + 0.1 * streak));
                    streak += 1; score += gained; updateHUD();
                    endRound(true, `✅ Correct: No Arbitrage (net $${best.net.toFixed(4)} ≤ threshold). Streak ${streak}x. +${gained} pts`);
                } else {
                    streak = 0; lives -= 1; updateHUD();
                    endRound(false, `❌ Arbitrage existed (best ${best.dir}, net $${best.net.toFixed(4)}). Lives left: ${lives}`);
                }
            });
            document.getElementById('btn-strategy').addEventListener('click', () => {
                if (!active) return;
                const threshold = Number(document.getElementById('arb-threshold').value || '0.01');
                const fee = Number(document.getElementById('arb-fee').value || '0.02');
                const slip = Number(document.getElementById('arb-slippage').value || '2');
                const best = computeArb(scenario, fee, slip);
                if (best.net > threshold) {
                    const gained = Math.floor(scoreDelta(remaining) * (1 + 0.1 * streak));
                    streak += 1; score += gained; updateHUD();
                    endRound(true, `🚀 Executed: ${best.dir}. Net $${best.net.toFixed(4)}. Streak ${streak}x. +${gained} pts`);
                } else {
                    streak = 0; lives -= 1; updateHUD();
                    endRound(false, `❌ No Arbitrage (net $${best.net.toFixed(4)} ≤ threshold). Lives left: ${lives}`);
                }
            });
        }
    };
})();

document.addEventListener('DOMContentLoaded', () => {
    // Landing overlay behavior
    const overlay = document.getElementById('landing-overlay');
    const enterBtn = document.getElementById('landing-enter');
    const bar = document.getElementById('landing-bar');
    let progress = 0;
    const tick = () => {
        progress = Math.min(100, progress + Math.random()*8 + 4);
        if (bar) bar.style.width = progress + '%';
        if (progress < 100) setTimeout(tick, 120);
    };
    tick();
    const dismiss = () => overlay && overlay.classList.add('hidden');
    if (enterBtn) enterBtn.addEventListener('click', dismiss);
    document.addEventListener('keydown', (e) => { if (e.key === 'Enter') dismiss(); });

    ArbitrageHunter.init();
    GreeksMastermind.init();
    VolatilityMaze.init();
    CurveCrafter.init();
});

// Greeks Mastermind
const GreeksMastermind = (() => {
    let params = null; // {S,K,T,r,hiddenSigma}
    let probesLeft = 5;
    let score = 0, round = 1, streak = 0;
    const TOTAL_ROUNDS = 5;

    function newRound() {
        params = {
            S: +(80 + Math.random()*40).toFixed(2),
            K: +(80 + Math.random()*40).toFixed(2),
            T: +(0.25 + Math.random()*1).toFixed(2),
            r: +(0.01 + Math.random()*0.08).toFixed(3),
            hiddenSigma: +(0.1 + Math.random()*0.4).toFixed(3)
        };
        probesLeft = 5;
        document.getElementById('gm-probes').textContent = String(probesLeft);
        document.getElementById('gm-feedback').innerHTML = '';
        document.getElementById('gm-params').textContent = `S=$${params.S}, K=$${params.K}, T=${params.T}y, r=${(params.r*100).toFixed(2)}%`;
        updateHUD();
    }

    function updateHUD() {
        document.getElementById('gm-score').textContent = String(score);
        const rEl = document.getElementById('gm-round'); if (rEl) rEl.textContent = String(round);
        const sEl = document.getElementById('gm-streak'); if (sEl) sEl.textContent = String(streak);
        const best = Number(localStorage.getItem('qz_gm_best') || '0');
        document.getElementById('gm-best').textContent = `${best}`;
        document.getElementById('lb-gm-best').textContent = `${best}`;
    }

    function useProbe(kind) {
        if (probesLeft <= 0) return;
        probesLeft -= 1;
        document.getElementById('gm-probes').textContent = String(probesLeft);
        const g = MathUtils.calculateGreeks(params.S, params.K, params.T, params.r, params.hiddenSigma);
        const value = kind === 'delta' ? g.delta : kind === 'gamma' ? g.gamma : kind === 'vega' ? g.vega : g.theta;
        const fb = document.getElementById('gm-feedback');
        const label = { delta: 'Δ', gamma: 'Γ', vega: 'ν', theta: 'Θ' }[kind];
        fb.innerHTML += `<div>Probe ${label}: ${Number(value).toFixed(6)}</div>`;
    }

    function submitGuess() {
        const guessPct = Number(document.getElementById('gm-guess').value || '20');
        const guess = guessPct/100;
        const err = Math.abs(guess - params.hiddenSigma);
        const base = Math.max(0, Math.floor(1000 * Math.exp(-20*err) + probesLeft*20));
        const roundScore = Math.floor(base * (1 + 0.1 * streak));
        score += roundScore; streak = err < 0.02 ? streak + 1 : 0;
        const fb = document.getElementById('gm-feedback');
        fb.innerHTML += `<div><strong>σ true:</strong> ${(params.hiddenSigma*100).toFixed(2)}% | <strong>Your guess:</strong> ${guessPct.toFixed(2)}% | <strong>+${roundScore} pts</strong></div>`;
        const best = Number(localStorage.getItem('qz_gm_best') || '0');
        if (score > best) localStorage.setItem('qz_gm_best', String(score));
        updateHUD();
        if (round < TOTAL_ROUNDS) { round += 1; newRound(); } else { round = 1; score = 0; streak = 0; newRound(); }
    }

    return {
        init() {
            newRound();
            document.getElementById('gm-probe-delta').addEventListener('click', () => useProbe('delta'));
            document.getElementById('gm-probe-gamma').addEventListener('click', () => useProbe('gamma'));
            document.getElementById('gm-probe-vega').addEventListener('click', () => useProbe('vega'));
            document.getElementById('gm-probe-theta').addEventListener('click', () => useProbe('theta'));
            document.getElementById('gm-submit').addEventListener('click', submitGuess);
            document.getElementById('gm-new').addEventListener('click', newRound);
        }
    };
})();

// Volatility Maze
const VolatilityMaze = (() => {
    let step = 0, te = 0, score = 0, state = null; // state holds S, K, T, r, sigmaPath[10]
    let lives = 3, streak = 0;

    function newPath() {
        const S = 100, K = 100, T = 0.25, r = 0.02;
        const sigmaBase = 0.2;
        const sigmaPath = Array.from({ length: 10 }, () => sigmaBase * (0.7 + Math.random()*0.8));
        state = { S, K, T, r, sigmaPath, currentS: S };
        step = 0; te = 0;
        updateHUD();
        document.getElementById('vm-feedback').innerHTML = '';
        document.getElementById('vm-hint').textContent = 'Path initialized. Choose hedge intensity each step.';
    }

    function updateHUD() {
        document.getElementById('vm-step').textContent = String(step);
        document.getElementById('vm-te').textContent = te.toFixed(4);
        document.getElementById('vm-score').textContent = String(score);
        const lEl = document.getElementById('vm-lives'); if (lEl) lEl.textContent = String(lives);
        const sEl = document.getElementById('vm-streak'); if (sEl) sEl.textContent = String(streak);
        const best = Number(localStorage.getItem('qz_vm_best') || '0');
        document.getElementById('vm-best').textContent = `${best}`;
        document.getElementById('lb-vm-best').textContent = `${best}`;
    }

    function doStep(mult) {
        if (step >= 10) return;
        const dt = (state.T) / 10;
        const sigma = state.sigmaPath[step];
        const dW = MathUtils.randomNormal(0, Math.sqrt(dt));
        const oldS = state.currentS;
        const newS = oldS * Math.exp((state.r - 0.5*sigma*sigma)*dt + sigma * dW);
        const g = MathUtils.calculateGreeks(oldS, state.K, state.T - step*dt, state.r, sigma);
        const targetHedge = g.delta; // ideal delta hedge
        const chosen = Math.max(0, Math.min(2, mult));
        const chosenHedge = chosen * targetHedge;
        const dS = newS - oldS;
        const localTE = Math.abs(chosenHedge - targetHedge) * Math.abs(dS) / Math.max(1, oldS);
        te += localTE;
        streak = localTE < 0.002 ? streak + 1 : 0;
        state.currentS = newS;
        step += 1;
        document.getElementById('vm-hint').textContent = `Step ${step}/10 complete. Local σ≈${(sigma*100).toFixed(1)}%, Δ≈${targetHedge.toFixed(3)}`;
        if (step === 10) finish();
        updateHUD();
    }

    function finish() {
        const roundScore = Math.floor((1000 / (1 + te)) * (1 + 0.05 * streak));
        score += roundScore;
        document.getElementById('vm-feedback').innerHTML = `Path finished. Tracking error=${te.toFixed(4)}. +${roundScore} pts`;
        const best = Number(localStorage.getItem('qz_vm_best') || '0');
        if (score > best) localStorage.setItem('qz_vm_best', String(score));
        updateHUD();
        if (lives > 0) newPath(); else { lives = 3; streak = 0; score = 0; newPath(); }
    }

    return {
        init() {
            newPath();
            document.getElementById('vm-start').addEventListener('click', () => { lives = 3; streak = 0; score = 0; newPath(); updateHUD(); });
            document.getElementById('vm-reset').addEventListener('click', () => { lives = 3; streak = 0; score = 0; newPath(); updateHUD(); });
            document.querySelectorAll('.vm-choice').forEach(btn => btn.addEventListener('click', (e) => {
                const mult = Number(e.currentTarget.getAttribute('data-mult'));
                doStep(mult);
            }));
        }
    };
})();

// Curve Crafter
const CurveCrafter = (() => {
    let score = 0, instruments = null; // deposit 3M, FRA 3x6, swap 2Y target rates
    let round = 1, streak = 0; const TOTAL_ROUNDS = 5;

    function randInstruments() {
        const dep = +(0.02 + Math.random()*0.04).toFixed(4); // 2% - 6%
        const fra = +(0.025 + Math.random()*0.05).toFixed(4); // 2.5% - 7.5%
        const swap = +(0.03 + Math.random()*0.05).toFixed(4); // 3% - 8%
        instruments = { dep, fra, swap };
        document.getElementById('cc-setup').textContent = `Targets: 3M Deposit=${(dep*100).toFixed(2)}%, 3x6 FRA=${(fra*100).toFixed(2)}%, 2Y Swap=${(swap*100).toFixed(2)}%`;
        document.getElementById('cc-feedback').innerHTML = '';
        updateHUD();
    }

    function updateHUD() {
        document.getElementById('cc-score').textContent = String(score);
        const rEl = document.getElementById('cc-round'); if (rEl) rEl.textContent = String(round);
        const sEl = document.getElementById('cc-streak'); if (sEl) sEl.textContent = String(streak);
        const best = Number(localStorage.getItem('qz_cc_best') || '0');
        document.getElementById('cc-best').textContent = `${best}`;
        document.getElementById('lb-cc-best').textContent = `${best}`;
    }

    function impliedFromDFs(df025, df050, df200) {
        // Simple ACT/365 approximations: 0.25y, 0.5y, 2.0y
        const depRate = (1/df025 - 1) / 0.25; // simple rate
        const fwd36 = (df025/df050 - 1)/0.25 * -1; // approximate forward from 0.25 to 0.5
        // Par swap rate 2Y semi-annual: R = (1 - DF(2)) / sum(DF(t_i)*tau)
        const tau = 0.5; const n = 4; // 4 periods from 0.5 to 2.0
        const df1 = df050, df2 = Math.sqrt(df050*df200), df3 = Math.cbrt(df050*df050*df200), df4 = df200; // crude interpolation
        const denom = df1*tau + df2*tau + df3*tau + df4*tau;
        const swapRate = (1 - df200) / Math.max(1e-6, denom);
        return { depRate, fwd36, swapRate };
    }

    function submit() {
        const df025 = Number(document.getElementById('cc-df-025').value || '0.99');
        const df050 = Number(document.getElementById('cc-df-050').value || '0.98');
        const df200 = Number(document.getElementById('cc-df-200').value || '0.90');
        const implied = impliedFromDFs(df025, df050, df200);
        const r1 = implied.depRate - instruments.dep;
        const r2 = implied.fwd36 - instruments.fra;
        const r3 = implied.swapRate - instruments.swap;
        const rss = r1*r1 + r2*r2 + r3*r3;
        const base = Math.max(0, Math.floor(1000 / (1 + 5000*rss)));
        const roundScore = Math.floor(base * (1 + 0.1 * streak));
        score += roundScore; streak = rss < 1e-6 ? streak + 1 : 0;
        document.getElementById('cc-feedback').innerHTML = `Residuals: dep=${(r1*100).toFixed(2)}bp, fra=${(r2*100).toFixed(2)}bp, swap=${(r3*100).toFixed(2)}bp. +${roundScore} pts`;
        const best = Number(localStorage.getItem('qz_cc_best') || '0');
        if (score > best) localStorage.setItem('qz_cc_best', String(score));
        updateHUD();
        if (round < TOTAL_ROUNDS) { round += 1; randInstruments(); } else { round = 1; score = 0; streak = 0; randInstruments(); }
    }

    return {
        init() {
            randInstruments();
            document.getElementById('cc-submit').addEventListener('click', submit);
            document.getElementById('cc-new').addEventListener('click', randInstruments);
        }
    };
})();


