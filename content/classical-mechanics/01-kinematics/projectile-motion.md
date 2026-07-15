---
title: 抛体运动
level: 3
order: 3
requires: [uniform-acceleration, newton-laws]
---

# 抛体运动

核心思想：**运动的独立性**。斜抛运动可分解为

- 水平方向：匀速直线运动（不受力）
- 竖直方向：竖直上抛 / 自由落体（只受重力）

::: demo projectile-motion

![抛体运动轨迹与受力分析](./assets/projectile-forces.svg)

:::

以抛出点为原点、抛射角 $\theta$、初速度 $v_0$：

$$
\begin{aligned}
x(t) &= v_0 \cos\theta \cdot t \\
y(t) &= v_0 \sin\theta \cdot t - \frac{1}{2} g t^2
\end{aligned}
$$

消去 $t$ 得**轨迹方程**（抛物线）：

$$
y = x\tan\theta - \frac{g x^2}{2 v_0^2 \cos^2\theta}
$$

## 关键结论

| 物理量 | 表达式 |
|---|---|
| 飞行时间 | $T = \dfrac{2 v_0 \sin\theta}{g}$ |
| 最大高度 | $H = \dfrac{v_0^2 \sin^2\theta}{2g}$ |
| 射程 | $R = \dfrac{v_0^2 \sin 2\theta}{g}$ |

> 射程在 $\theta = 45^\circ$ 时最大。如图所示，最高点处竖直速度为零，只剩水平分量 $v_x$，但重力 $mg$ 始终存在——**速度为零的方向上仍然可以有力**。
