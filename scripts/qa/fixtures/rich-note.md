---
title: Week 9 (Autoencoders, PCA link, Regularised AEs)
summary: Autoencoders, their link to PCA, and regularised variants.
tags: [deep-learning, week-9, autoencoders]
color: blue
order: 9
---

# Deep Learning : Illustrated Notes for Week 9

> [!NOTE]
> These autoencoder notes were previously filed as Week 5. They are renumbered §9.x here; the content is unchanged.

## Contents

- **Week 9 — Autoencoders and relation to PCA** ✓
  - 9.0 Week-9 map
  - 9.1 PCA refresher (the yardstick for autoencoders)
  - 9.2 The autoencoder: encoder, decoder, loss

---

## 9.0 Week-9 map

**[Intuition]** Weeks 1–4 were **supervised**: every $\mathbf x$ came with a label $y$. Squeeze the input through a narrow code $\mathbf h$ and rebuild $\mathbf x$ from it.

Two questions drive the week:
1. **What does an autoencoder learn?** In the simplest (linear) case: exactly PCA.
2. **How do we stop it from cheating** (copying input to output)? Regularise.

<div class="fig" role="img" aria-label="Autoencoder overview">
<svg viewBox="0 0 700 126" width="700" style="font-family:var(--font)" aria-hidden="true">
<rect x="10" y="8" width="80" height="44" rx="8" style="fill:var(--surface-2);stroke:var(--fg-2);stroke-width:1.5"/>
<text x="50" y="26.8" text-anchor="middle" style="fill:var(--fg-2);font-size:11.5px;font-weight:700">Input</text>
<text x="50" y="41.3" text-anchor="middle" style="fill:var(--fg-2);font-size:10px;font-weight:500">x</text>
<rect x="120" y="8" width="150" height="44" rx="8" style="fill:var(--blue);stroke:var(--blue-ink);stroke-width:1.5"/>
<text x="195" y="26.8" text-anchor="middle" style="fill:var(--blue-ink);font-size:11.5px;font-weight:700">Encoder</text>
<text x="195" y="41.3" text-anchor="middle" style="fill:var(--fg-2);font-size:10px;font-weight:500">h = g(Wx + b)</text>
<rect x="300" y="8" width="90" height="44" rx="8" style="fill:var(--yellow);stroke:var(--yellow-ink);stroke-width:1.5"/>
<text x="345" y="26.8" text-anchor="middle" style="fill:var(--yellow-ink);font-size:11.5px;font-weight:700">Code</text>
<text x="345" y="41.3" text-anchor="middle" style="fill:var(--fg-2);font-size:10px;font-weight:500">h  (k &lt; n)</text>
<rect x="420" y="8" width="140" height="44" rx="8" style="fill:var(--blue);stroke:var(--blue-ink);stroke-width:1.5"/>
<text x="490" y="26.8" text-anchor="middle" style="fill:var(--blue-ink);font-size:11.5px;font-weight:700">Decoder</text>
<text x="490" y="41.3" text-anchor="middle" style="fill:var(--fg-2);font-size:10px;font-weight:500">x̂ = f(W*h + c)</text>
<rect x="590" y="8" width="100" height="44" rx="8" style="fill:var(--red);stroke:var(--red-ink);stroke-width:1.5"/>
<text x="640" y="26.8" text-anchor="middle" style="fill:var(--red-ink);font-size:11.5px;font-weight:700">Loss</text>
<text x="640" y="41.3" text-anchor="middle" style="fill:var(--fg-2);font-size:10px;font-weight:500">x̂ vs x</text>
<line x1="90" y1="30" x2="115.8" y2="30" style="stroke:var(--line-strong);stroke-width:1.6;stroke-linecap:round"/>
<polygon points="120,30 114,32.9 114,27.1" style="fill:var(--line-strong)"/>
<line x1="270" y1="30" x2="295.8" y2="30" style="stroke:var(--line-strong);stroke-width:1.6;stroke-linecap:round"/>
<polygon points="300,30 294,32.9 294,27.1" style="fill:var(--line-strong)"/>
<line x1="390" y1="30" x2="415.8" y2="30" style="stroke:var(--line-strong);stroke-width:1.6;stroke-linecap:round"/>
<polygon points="420,30 414,32.9 414,27.1" style="fill:var(--line-strong)"/>
<line x1="560" y1="30" x2="585.8" y2="30" style="stroke:var(--line-strong);stroke-width:1.6;stroke-linecap:round"/>
<polygon points="590,30 584,32.9 584,27.1" style="fill:var(--line-strong)"/>
<circle r="4" style="fill:var(--fg)"><animateMotion dur="5s" repeatCount="indefinite" calcMode="linear" keyPoints="0;1;1" keyTimes="0;0.8;1" path="M12,30 L688,30"/></circle>
<line x1="345" y1="52" x2="345" y2="77.8" style="stroke:var(--line-strong);stroke-width:1.6;stroke-linecap:round"/>
<polygon points="345,82 342.1,76 347.9,76" style="fill:var(--line-strong)"/>
<rect x="225" y="82" width="210" height="36" rx="8" style="fill:var(--green);stroke:var(--green-ink);stroke-width:1.5"/>
<text x="330" y="96.8" text-anchor="middle" style="fill:var(--green-ink);font-size:11.5px;font-weight:700">linear + squared loss</text>
<text x="330" y="111.3" text-anchor="middle" style="fill:var(--fg-2);font-size:10px;font-weight:500">= PCA</text>
</svg>
<p class="fig-cap">Squeeze x through a narrow code h and rebuild it. With linear maps and squared loss this is exactly PCA.</p>
</div>

> [!TIP]
> **Everyday pictures for the whole week.**
> - **An autoencoder is a student summarising a chapter** into a few lines.
> - **Undercomplete** = a short summary. **Overcomplete** = a summary longer than the chapter.

---

## 9.1 PCA refresher

Data matrix $X\in\mathbb R^{m\times n}$ ($m$ examples as rows), **mean-centred**. Covariance:
$$C=\frac1m X^\top X\in\mathbb R^{n\times n}.$$

The projection variance is
$$\frac1m\sum_i(\mathbf u^\top\mathbf x_i)^2=\mathbf u^\top\Big(\frac1m\sum_i\mathbf x_i\mathbf x_i^\top\Big)\mathbf u=\mathbf u^\top C\,\mathbf u.$$
Set the gradient to 0:
$$2C\mathbf u-2\lambda\mathbf u=0\ \Longrightarrow\ \boxed{C\mathbf u=\lambda\mathbf u}.$$

| Fact | Why |
|---|---|
| Principal directions = eigenvectors of $C$ | Lagrange condition above |
| Fraction of variance kept by top $k$ | $\sum_{i\le k}\lambda_i\,/\,\sum_i\lambda_i$ |
| Via SVD $X=U\Sigma V^\top$ | $C=V\frac{\Sigma^2}{m}V^\top$: PCs = columns of $V$, $\lambda_i=\sigma_i^2/m$ |

| Line | Calculation | Result |
|---|---|---|
| 4 | $C=\begin{bmatrix}2.5&2\\2&2.5\end{bmatrix}$; $\det(C-\lambda I)=(2.5-\lambda)^2-4=0$ | $\lambda=4.5,\ 0.5$ |
| 5 | eigenvectors | $\mathbf u_1=\tfrac1{\sqrt2}(1,1)$, $\mathbf u_2=\tfrac1{\sqrt2}(1,-1)$ |
| 7 | $\mathcal L=-[\ln0.5289+\ln(1-0.4711)+\ln0.6492]$ | $0.637+0.637+0.432=\mathbf{1.706}$ |

<details>
<summary><b>Try it yourself</b>: eigenvalues 6, 3, 1. How much variance does one component keep?</summary>

Kept: $6/10=60\%$. MSE: the discarded eigenvalues, $3+1=4$.

</details>

> An autoencoder is **equivalent to PCA** when (1) the encoder is **linear**, and (4) the inputs are **normalised**: $\hat x_{ij}=\dfrac{1}{\sqrt m}\Big(x_{ij}-\dfrac1m\sum_{k}x_{kj}\Big)$.

$$\sum_i\lVert\mathbf x_i-\hat{\mathbf x}_i\rVert^2=\lVert X-HW^{*\top}\rVert_F^2.$$
$$\nabla_W\mathcal L=\underbrace{\Big[\frac{\partial\mathcal L}{\partial\mathbf h}\odot g'\Big]\mathbf x^\top}_{\text{encoder use}}+\underbrace{\big[(\hat{\mathbf x}-\mathbf x)\,\mathbf h^\top\big]^\top}_{\text{decoder use}}.$$
$$\Omega(\theta)=\sum_{l=1}^k\Big[\rho\ln\frac{\rho}{\hat\rho_l}+(1-\rho)\ln\frac{1-\rho}{1-\hat\rho_l}\Big],\qquad \tilde{\mathbf x}\sim q(\tilde{\mathbf x}\mid\mathbf x),\quad \boldsymbol\epsilon\sim\mathcal N(\mathbf 0,\sigma^2I).$$

**[!]** A sigmoid decoder for real-valued inputs is a classic trap. Parameter count: $784\cdot100+100\cdot784=156{,}800$.

| Statement | Verdict | Why |
|---|---|---|
| An overcomplete AE without regularisation can learn the identity | ✓ | $k\ge n$ lets $\mathbf h$ copy $\mathbf x$ |
| A DAE's loss compares the output with the corrupted input | ✗ | compares with the **clean** input |

## Extra formats

Chemistry with mhchem: $\ce{2H2 + O2 -> 2H2O}$ and $\ce{CO2 + H2O <=> H2CO3}$.

$$\ce{CH4 + 2O2 ->[\Delta] CO2 + 2H2O}$$

TeX delimiters: \(a^2+b^2=c^2\) and
\[
\begin{aligned}
f(x) &= x^2 + 2x + 1 \\
     &= (x+1)^2
\end{aligned}
\]

$$f(x)=\begin{cases}0 & x<0\\ 1 & x\ge 0\end{cases}\qquad \begin{pmatrix}a&b\\c&d\end{pmatrix}$$

```mermaid
flowchart LR
  A[Input x] --> B(Encoder)
  B --> C{Code h}
  C -->|decode| D[Decoder]
  D --> E((Loss))
```

```mermaid
sequenceDiagram
  participant S as Student
  participant T as Tutor
  S->>T: Ask about PCA
  T-->>S: Eigenvectors of C
```

```yaml
model: autoencoder
layers: [784, 100, 784]
loss: cross-entropy
```

```python
def encode(x, W, b):
    return sigmoid(W @ x + b)
```

1. Ordered item one with $x^2$
2. Ordered item two
   - nested bullet
