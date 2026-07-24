---
title: 斜坡估计理论
level: 1
order: 2
sections: true
---

# 斜坡角估计的数学与物理

> TWIP 平衡车 · 理论卷（含物理基础）

本卷从坐标系约定出发，推导 IMU 量测、可观测性、沿坡动力学（牛顿直觉 + 拉格朗日），再建立三类估计器，并给出误差预算。沿坡动力学一章已并入原《物理基础卷》的逐项拆解，避免与式 (7a) / (★) 重复叙述。

配套：简化实现卷（`slope_kf_simple`）给出一维 KF 代码。

![坐标系与角度定义](./assets/coords-angles.svg)

全文颜色即记号：$\alpha$ = 斜坡角（上坡为正）· $\theta$ = 车体相对铅垂线的俯仰角（前倾为正）· $s, v$ = 沿坡弧长与速度。

## 记号、坐标系与三条防错规则 {#notation level=1}

斜坡估计中绝大多数「公式推不对 / 代码调不出」的问题，根源都是坐标系与符号约定不一致。全文只使用这一套约定。

### 符号表

| 符号 | 含义 | 约定 / 本车数值 |
| --- | --- | --- |
| $\alpha$ | 斜坡角 | 坡面与水平面夹角，**上坡为正**；环境量，待估计 |
| $\theta$ | 车体俯仰角 | 连杆偏离**铅垂线**的角度，**前倾为正**；机器人状态 |
| $s$, $v=\dot{s}$ | 沿坡弧长与速度 | 沿坡面方向，上坡为正 |
| $r$ | 轮半径 | $0.0325\,\mathrm{m}$ |
| $M$ | 整车总质量 | $m_b + 2m_w = 0.756\,\mathrm{kg}$ |
| $m_b$, $L$ | 车体质量与质心到轮轴距离 | $L \approx 0.0345\,\mathrm{m}$ |
| $I_b$, $I_w$ | 车体绕质心 / 两轮合计转动惯量 | 由 URDF 读取；$I_w \approx 2\times 10^{-5}\,\mathrm{kg\cdot m}^{2}$ |
| $\ell$ | IMU 到轮轴距离（沿连杆） | $\approx 0.0345\,\mathrm{m}$（与质心同高时 $\ell=L$） |
| $\mathbf{f}=(f_x,f_z)$ | 加速度计比力（车体系） | $\mathbf{f}=\mathbf{a}-\mathbf{g}$；静止直立 $f_z=+g$ |
| $\omega_m$ | 陀螺俯仰角速率 | 已对齐为 $\dot{\theta}$ 方向：$\omega_m=\dot{\theta}+b_g+n_g$ |
| $\tau$ | 两电机施加于轮的**总**力矩 | 驱动车前进（上坡）为正 |
| $g$ | 重力加速度 | gz-sim 默认 **9.8**（公式推导用 9.81 亦可，须与世界一致） |

### 坐标系与旋转

世界系 W：$x_W$ 水平指向前进方向、$z_W$ 竖直向上。车体系 B：$x_B$ 指向车头、$z_B$ 沿连杆向上。车体系向世界系的旋转为：

$$
\begin{pmatrix} u_{xW} \\ u_{zW} \end{pmatrix}
=
\begin{pmatrix} \cos\theta & \sin\theta \\ -\sin\theta & \cos\theta \end{pmatrix}
\begin{pmatrix} u_{xB} \\ u_{zB} \end{pmatrix}
\tag{1}
$$

自检：$\theta>0$（前倾）时，车体 $z_B$ 轴 $(0,1)$ 映射为 $(\sin\theta,\cos\theta)$，向前上方倾斜——与「前倾为正」一致。

### 三条防错规则

1. **每个角写清楚「相对谁」。** $\theta$ 相对铅垂线，$\alpha$ 相对水平面。任何「车体相对坡面的角度」都写成 $\theta+\alpha$，不引入第三个角符号。
2. **比力约定先做静态实验。** 静止直立时 $f_z=+g$（gz-sim 即此约定）。若实机输出 $-g$，则所有含 $\mathbf{f}$ 的公式整体变号。
3. **陀螺先对齐再进公式。** 在驱动接口层把符号对齐成 $\omega_m\approx\dot{\theta}$，此后全部公式不再出现符号分支。

## IMU 量测模型 {#imu level=1 requires=slope_estimation_theory#notation}

给定真实状态 $(\theta,\dot{\theta},v,\dot{v})$ 与环境 $\alpha$，IMU 到底读出什么。路径：IMU 位置 → 两次求导得加速度 → 减重力得比力 → 旋回车体系。

### 世界系位置与加速度

轮轴沿坡：$\mathbf{p}_a=(s\cos\alpha,\, s\sin\alpha)$。IMU 在连杆上距轮轴 $\ell$ 处：

$$
\mathbf{p}=\mathbf{p}_a+\ell(\sin\theta,\cos\theta)
$$

对时间求导两次：

$$
\mathbf{a}_W=\ddot{\mathbf{p}}=
\begin{pmatrix}
\dot{v}\cos\alpha+\ell\ddot{\theta}\cos\theta-\ell\dot{\theta}^{2}\sin\theta \\
\dot{v}\sin\alpha-\ell\ddot{\theta}\sin\theta-\ell\dot{\theta}^{2}\cos\theta
\end{pmatrix}
\tag{2}
$$

三项含义：沿坡平移加速度 $\dot{v}$、连杆摆动的切向加速度 $\ell\ddot{\theta}$、向心加速度 $\ell\dot{\theta}^{2}$。

### 比力与车体系分量

比力 $\mathbf{f}=\mathbf{a}-\mathbf{g}$，其中 $\mathbf{g}_W=(0,-g)$。旋到车体系后：

$$
\begin{aligned}
f_x &= \dot{v}\cos(\theta+\alpha)+\ell\ddot{\theta}-g\sin\theta \\
f_z &= \dot{v}\sin(\theta+\alpha)-\ell\dot{\theta}^{2}+g\cos\theta
\end{aligned}
\tag{3}
$$

$$
\omega_m=\dot{\theta}+b_g+n_g
\tag{4}
$$

$\theta+\alpha$ 的几何意义：行进方向在水平面上方 $\alpha$，车体 $x_B$ 在水平面下方 $\theta$，夹角恰为 $\theta+\alpha$。

### 三个自检

- **静止直立**（$\dot{v}=\dot{\theta}=\ddot{\theta}=\theta=0$）：$\mathbf{f}=(0,g)$。
- **静止但前倾 $\theta$**：$\mathbf{f}=(-g\sin\theta,\, g\cos\theta)$。前倾时 $f_x$ 为**负**——决定后文反正切符号。
- **平地匀加速、车体竖直**（$\alpha=\theta=0$）：$\mathbf{f}=(\dot{v},g)$。

> 后面所有估计器——姿态滤波、运动学通道、联合 EKF——全部是对 (3)(4) 的不同代数重排或线性化。

## 加速度计姿态的误差结构 {#acc-attitude level=2 requires=slope_estimation_theory#imu}

「加速度计姿态」定义为：

$$
\theta_{\mathrm{acc}}=\mathrm{atan2}(-f_x,\, f_z)
\tag{5}
$$

负号来自上一节第二项自检。把 (3) 代入，小角度、慢摆动近似下一阶展开：

$$
\theta_{\mathrm{acc}}\approx\theta-\frac{\dot{v}+\ell\ddot{\theta}}{g}
\tag{6}
$$

> **结论 3.1**　加速度计姿态不是 $\theta$ 的无偏观测：前向加速度 $\dot{v}$ 会让机器人「看起来」在后仰，比例为 $\dot{v}/g$——每 $1\,\mathrm{m/s}^{2}$ 约合 **5.85°** 假姿态。连杆角加速度贡献 $\ell\ddot{\theta}/g$（本车 $\ell\approx 0.035\,\mathrm{m}$，$\ddot{\theta}=10\,\mathrm{rad/s}^{2}$ 时约 $2°$）。

两条推论：

1. 姿态互补滤波增益必须小，让瞬态信赖陀螺积分；
2. 污染项携带 $\dot{v}$ 信息——运动学通道正是把被姿态滤波「丢弃」的部分捡回来，反解 $\alpha$。

## 可观测性 {#observability level=2 requires=slope_estimation_theory#imu,slope_estimation_theory#dynamics}

### 反例：两个物理上不同、量测上全同的场景

场景 A：平地静止直立（$\alpha=0,\theta=0$）。场景 B：10° 坡上静止直立（$\alpha=10°,\theta=0$）。两者均有 $\dot{v}=\dot{\theta}=\ddot{\theta}=0$，于是

$$
\mathbf{f}=(0,g),\quad \omega_m=b_g+n_g,\quad \omega_{\text{轮}}=0
\quad\text{——与 }\alpha\text{ 完全无关}
$$

> **命题 4.1（运动学不可观）**　在任何满足 $\dot{v}\equiv 0$ 的轨迹上，$\partial\mathbf{f}/\partial\alpha=\mathbf{0}$。仅凭 IMU 与里程计（不用动力学），斜坡角在稳态下不可观测。

普通汽车能直接用加计估坡，是因为底盘被约束为平行于路面（$\theta\equiv-\alpha$）；平衡车姿态由控制器决定、与坡面解耦，该约束不存在。

### 动力学如何恢复可观测性

我们还知道自己施加了多少力矩 $\tau$。冻结俯仰后的沿坡动力学：

$$
\tilde{m}\dot{v}=\frac{\tau}{r}-Mg\sin\alpha,\quad \tilde{m}=M+\frac{I_w}{r^{2}}
$$

把 $\alpha$ 增广为常值状态，子系统 $x=(v,\alpha)$、输出 $y=v$ 在 $\alpha_0$ 处线性化：

$$
A=\begin{pmatrix}0&-(Mg/\tilde{m})\cos\alpha_0\\0&0\end{pmatrix},\quad
C=[1\ 0],\quad
\mathcal{O}=\begin{pmatrix}1&0\\0&-(Mg/\tilde{m})\cos\alpha_0\end{pmatrix}
$$

> **结论 4.2**　只要 $\cos\alpha_0\neq 0$，$\mathcal{O}$ 满秩。**斜坡角的稳态可观测性来自动力学模型与已知输入 $\tau$，而非来自传感器本身。**

估计架构：**瞬态**用运动学通道，**稳态**用动力学观测器，两者互补融合。

## 沿坡动力学 {#dynamics level=1 requires=slope_estimation_theory#notation}

本章合并原理论卷拉格朗日推导与物理基础卷对核心方程的逐项拆解。主线方程：

$$
\boxed{\tilde{m}\dot{v}=\frac{\tau}{r}-Mg\sin\alpha-cv}
\quad\text{(★)}
$$

它等于完整纵向方程 (7a) 冻结俯仰后的形式，也是 $z_{\mathrm{dyn}}$ 的分子来源。

### 重力分量 $Mg\sin\alpha$

重力 $Mg$ 竖直向下；影响沿坡运动的只有平行坡面分量：

$$
\text{沿坡（向下拖车）}=Mg\sin\alpha,\quad
\text{垂直坡面（压向坡面）}=Mg\cos\alpha
$$

垂直分量被支撑力 $N$ 抵消；**$\alpha$ 进入动力学的唯一显式入口**是沿坡分量。几何上：重力 ⊥ 水平面、坡面法线 ⊥ 坡面，两组垂直关系夹角均为 $\alpha$，故投影分别为 $\sin\alpha$ 与 $\cos\alpha$。

![重力分解](./assets/gravity-decomposition.svg)

本车数字：$M=0.756\,\mathrm{kg}$，$g=9.8$。10° 坡沿坡拖力 $\approx 1.29\,\mathrm{N}$，轮轴力矩 $\approx 0.0418\,\mathrm{N\cdot m}$；20° 坡约 $2.53\,\mathrm{N}$。估计误差 $1°$ 大致对应前馈偏差约 $0.13\,\mathrm{N}$。

### 力矩如何变成推力：$\tau/r$ 与纯滚动

电机力矩 $\tau$ 使轮胎相对地面向后蹭；**真正推车的是地面静摩擦力 $F$**（沿坡向前）。轮转动方程：

$$
I_w\dot{\omega}=\tau-Fr\quad\Longrightarrow\quad F=\frac{\tau-I_w\dot{\omega}}{r}
$$

$I_w\dot{\omega}$ 很小时 $F\approx\tau/r$。不打滑时接触点瞬时速度为零：

$$
v=r\omega,\quad \dot{v}=r\dot{\omega}
$$

该约束锁定轮转角与平移，支撑里程计 $v=r(\omega_L+\omega_R)/2$；打滑时动力学观测与里程计**同时**失真。

> 纯滚动时静摩擦不做功（接触点瞬时静止）。推动车前进的能量全部来自电机 $\tau\omega$，静摩擦只负责把转动趋势转化为平移。

### 轮的转动惯量为什么是「额外质量」$I_w/r^{2}$

加速既要平移质量，也要让轮转得更快。在 $\omega=v/r$ 下：

$$
T_{\text{轮}}=\tfrac12(2m_w)v^{2}+\tfrac12 I_w\omega^{2}
=\tfrac12\left(2m_w+\frac{I_w}{r^{2}}\right)v^{2}
$$

$$
\tilde{m}=M+\frac{I_w}{r^{2}}
$$

本车 $I_w/r^{2}\approx 0.019\,\mathrm{kg}$（约总质量 2.5%）。漏掉它，加减速时会把加速力矩开销误记到「坡」头上。为什么除以 $r^{2}$：一次来自 $\omega=v/r$，另一次来自转动动能里的 $\omega^{2}$。

### 牛顿–欧拉组装 (★)

冻结俯仰（$\theta$ 不变），对轮与车体分别写方程，设轮轴沿坡内力为 $H$（车体推轮为正）：

$$
\begin{aligned}
\text{轮·转动：}\quad & I_w\dot{\omega}=\tau-Fr \\
\text{轮·平动：}\quad & 2m_w\dot{v}=F-2m_w g\sin\alpha+H \\
\text{体·平动：}\quad & m_b\dot{v}=-H-m_b g\sin\alpha
\end{aligned}
$$

两平动方程相加，$H$ 相消得 $M\dot{v}=F-Mg\sin\alpha$。代入 $F=\tau/r-(I_w/r^{2})\dot{v}$ 并加耗散项，即得 (★)。

| 项 | 物理身份 |
| --- | --- |
| $\tilde{m}\dot{v}$ | 平移惯性 + 轮折算转动惯性 |
| $\tau/r$ | 地面静摩擦推力 |
| $Mg\sin\alpha$ | 重力沿坡分量——坡的指纹 |
| $cv$ | 耗散的线性打包 |

动力学观测把 (★) 对 $\sin\alpha$ 求解——对任意瞬间都成立，不限于稳态。

### 拉格朗日完整形式与平衡解

取广义坐标 $(s,\theta)$，纯滚动 $\phi=s/r$。动能与势能：

$$
\begin{aligned}
T&=\tfrac12\tilde{m}\dot{s}^{2}+\tfrac12(I_b+m_b L^{2})\dot{\theta}^{2}+m_b L\dot{s}\dot{\theta}\cos(\theta+\alpha) \\
V&=Mgs\sin\alpha+m_b gL\cos\theta,\quad
Q_s=\tau/r,\quad Q_\theta=-\tau
\end{aligned}
$$

$Q_\theta=-\tau$ 是电机反力矩——「加速时先后仰」的来源。欧拉–拉格朗日：

$$
\tilde{m}\ddot{s}+m_b L\bigl[\ddot{\theta}\cos(\theta+\alpha)-\dot{\theta}^{2}\sin(\theta+\alpha)\bigr]+Mg\sin\alpha=\frac{\tau}{r}
\tag{7a}
$$

$$
(I_b+m_b L^{2})\ddot{\theta}+m_b L\ddot{s}\cos(\theta+\alpha)-m_b gL\sin\theta=-\tau
\tag{7b}
$$

自检：$\alpha=0$ 退化为平地 WIP；$\tau=0$ 时 (7b) 给出 $\ddot{\theta}\propto+\sin\theta$（倒立摆不稳定）。冻结 $\ddot{\theta}=\dot{\theta}=0$ 后 (7a) 即回到 (★)（再补 $cv$）。

平衡解（$\ddot{s}=\ddot{\theta}=\dot{\theta}=0$）：

$$
\tau_{\mathrm{eq}}=Mgr\sin\alpha,\quad
\sin\theta_{\mathrm{eq}}=\frac{Mr}{m_b L}\sin\alpha
\tag{8}
$$

> **结论 5.1**　坡上维持平衡需要持续力矩 $\tau_{\mathrm{eq}}$（前馈 $\tau_{\mathrm{ff}}=Mgr\sin\hat{\alpha}$ 的出处），且车体必须向坡上方前倾。本车 $Mr/(m_b L)\approx 1$——平衡俯仰与坡角同量级。LQR 参考点应移到 $\theta_{\mathrm{eq}}(\hat{\alpha})$，否则与前馈打架。

供 EKF 的状态空间形式（质量矩阵）：

$$
\begin{pmatrix}
\tilde{m} & m_b L\cos(\theta+\alpha) \\
m_b L\cos(\theta+\alpha) & I_b+m_b L^{2}
\end{pmatrix}
\begin{pmatrix}\ddot{s}\\\ddot{\theta}\end{pmatrix}
=
\begin{pmatrix}
\tau/r+m_b L\dot{\theta}^{2}\sin(\theta+\alpha)-Mg\sin\alpha \\
-\tau+m_b gL\sin\theta
\end{pmatrix}
\tag{9}
$$

### 摩擦项 $cv$：三种耗散的粗略打包

| 机制 | 真实形式 | 特征 |
| --- | --- | --- |
| 电机反电动势 + 轴承粘性 | $\propto v$（真线性） | $cv$ 对它精确 |
| 滚动阻力 | $\approx C_r Mg\cos\alpha\cdot\mathrm{sign}(v)$ | 与速度无关 |
| 库仑干摩擦 | $\approx$ 常数 $\cdot\mathrm{sign}(v)$ | $v=0$ 附近难建模 |

$c$ 只是工作速度范围内的**拟合斜率**。更好辨识：取 2–3 个速度点对 $(v,\tau/r)$ 直线拟合——斜率是真 $c$，截距是常数阻力。$v\approx 0$ 时把 $cv$ 置零——坡上悬停时动力学观测反而最干净。

### 摆动耦合项：来历与量级

解冻俯仰后，(★) 左边多出 $m_b L[\ddot{\theta}\cos(\theta+\alpha)-\dot{\theta}^{2}\sin(\theta+\alpha)]$。物理来历：质心在轮轴上方 $L$ 处，摆动在借用/归还沿坡动量；结构与 IMU 杆臂项同源。

本车 $m_b L\approx 0.026\,\mathrm{kg\cdot m}$：平衡良好时 $\ddot{\theta}\sim 1\,\mathrm{rad/s}^{2}$ → 约 $0.026\,\mathrm{N}$（10° 坡重力的 2%）；过坡脚 $\ddot{\theta}\sim 5$–$10\,\mathrm{rad/s}^{2}$ → 10–20%。**稳态可丢，瞬态毛刺主因**；KF 中记入 $R_{\mathrm{dyn}}$，完整实现可用陀螺实时补偿。

### 能量视角：功率账本

(★) 两边乘 $v$：

$$
\tau\omega=\frac{d}{dt}\!\left(\tfrac12\tilde{m}v^{2}\right)+Mgv\sin\alpha+cv^{2}
$$

电机功率 = 动能变化率 + **势能增长率** + 耗散率。$v\sin\alpha$ 是竖直爬升速率。$z_{\mathrm{dyn}}$ 查「力形式」账，$z_{\mathrm{kin}}$ 用竖直残差查「几何形式」——同一 $\sin\alpha$ 的两条独立通道。例：$0.3\,\mathrm{m/s}$ 爬 10°，势能功率 $\approx 0.39\,\mathrm{W}$；悬停 $v=0$ 账面平衡但电机仍出力矩——**出力矩 ≠ 做功**。

### 静摩擦极限与假设清单

悬停需 $Mg\sin\alpha$，静摩擦上限 $F\le\mu Mg\cos\alpha$：

$$
\tan\alpha\le\mu
$$

仿真 $\mu=1.2$ → 极限约 $50°$。真实上限还受电机饱和与平衡极限 (8) 约束，取三者最小。接近牵引极限时微滑，$v=r\omega$ 高估车速，$z_{\mathrm{dyn}}$ 与里程计应冻结。

| 假设 | 失效症状 |
| --- | --- |
| 纯滚动 | $z_{\mathrm{dyn}}$ 与 $v$ 同时失真；左右轮速劈叉 |
| 刚性轮、点接触 | 有效半径 $<r$，等效 $r$ 参数偏差（式 14：1% → 1%） |
| 二维纵向平面 | 斜向上坡时估出 $\alpha\cos(\text{航向偏角})$——是几何事实 |
| $\alpha$ 分段常数 | 连续起伏地形上 $\hat{\alpha}$ 滞后 |
| $\tau$ 指令 = 实际输出 | 死区/饱和/延迟进入查账误差 |
| 耗散 $\approx cv$ | 匀速时残余假坡度 |

## 运动学通道 {#kinematic level=2 requires=slope_estimation_theory#observability,slope_estimation_theory#acc-attitude}

### 杆臂修正引理

$$
f_x^{c}=f_x-\ell\ddot{\theta},\quad f_z^{c}=f_z+\ell\dot{\theta}^{2}
\tag{10}
$$

> **引理 6.1**　用真实 $\theta$ 按 (1) 旋到世界系，摆动项精确消去：
>
> $$
> f_{Wx}=\dot{v}\cos\alpha,\quad f_{Wz}-g=\dot{v}\sin\alpha
> \tag{11}
> $$

世界系比力残差就是沿坡加速度，方向即坡向。斜坡信息以 $\dot{v}$ 为「载波」——再次印证命题 4.1。

### 三种代数形式

| 形式 | 公式 | 失效 / 主导误差 |
| --- | --- | --- |
| 正弦式（推荐） | $\sin\hat{\alpha}=(f_{Wz}-g)/\dot{v}_{\mathrm{odom}}$ | $\dot{v}\to 0$ 除零；门限或自适应 $R$ 守护 |
| 正切式（免里程计） | $\tan\hat{\alpha}=(f_{Wz}-g)/f_{Wx}$ | 小量之比，噪声放大更凶 |
| 递推最小二乘 RLS | 斜率 $\beta=\sin\alpha$，增益随 $\dot{v}^{2}$ 加权 | 靠遗忘因子 $\lambda$ 跟踪坡变化 |

### 姿态误差如何传入

实际旋转用 $\hat{\theta}=\theta+\varepsilon$：

$$
\delta f_{Wz}\approx-\dot{v}\,\varepsilon\quad\Longrightarrow\quad\delta(\sin\hat{\alpha})\approx-\varepsilon
\tag{12}
$$

> **结论 6.2**　姿态误差**一比一**转化为运动学坡角误差：$\delta\hat{\alpha}_{\mathrm{kin}}\approx-\varepsilon$，与 $\dot{v}$ 无关。运动学通道的精度天花板 = 姿态滤波精度。

## 动力学观测器 {#dynamic-obs level=2 requires=slope_estimation_theory#dynamics,slope_estimation_theory#observability}

### 从 (7a) 反解坡角

$$
\sin\hat{\alpha}_{\mathrm{dyn}}=
\frac{\tau/r-\tilde{m}\dot{v}-m_b L[\ddot{\theta}\cos(\hat{\theta}+\hat{\alpha})-\dot{\theta}^{2}\sin(\hat{\theta}+\hat{\alpha})]-cv}{Mg}
\tag{13}
$$

耦合项通常不足满量程 2%，简化实现可丢弃；过坡脚振荡瞬间保留能压低毛刺。简化卷中的 $z_{\mathrm{dyn}}$ 即对本式取 $\mathrm{asin}$（并省略耦合项）。

### 参数敏感性

坡上定点稳态 $\sin\hat{\alpha}=\tau/(Mgr)$：

$$
\frac{\delta(\sin\hat{\alpha})}{\sin\alpha}=-\frac{\delta M}{M}-\frac{\delta r}{r};\quad
\delta(\sin\hat{\alpha})=-\frac{\delta c\cdot v}{Mg}
\tag{14}
$$

> **结论 7.1**　$M$ 或 $r$ 每偏 1%，坡角相对误差偏 1%。粘性系数 $c$ 造成与速度成正比、与坡角无关的加性偏差——平地匀速实验可辨识 $c=\tau/(rv)$。

### 与前馈闭环的代数环

下游含 $\tau_{\mathrm{ff}}(\hat{\alpha})$，而 (13) 又以 $\tau$ 为输入。(13) 是力矩平衡的重排，对任何实际 $\tau$ 都成立；须用**上一控制周期实际下发的总力矩**。会出错的变体：① 用去掉前馈后的残差力矩（$\hat{\alpha}\to 0$ 塌缩）；② 同一周期内先算 $\tau(\hat{\alpha}_k)$ 再算 $\hat{\alpha}_k(\tau)$（真代数环）。

## 卡尔曼与联合 EKF {#kf level=2 requires=slope_estimation_theory#kinematic,slope_estimation_theory#dynamic-obs}

### 姿态互补滤波的定量误差

$$
\dot{\hat{\theta}}=\omega_m+\frac{1}{\tau_a}(\theta_{\mathrm{acc}}-\hat{\theta})
\quad\Longrightarrow\quad
\varepsilon_{ss}=b_g\tau_a-\frac{\dot{v}}{g}
\tag{15}
$$

典型 MEMS 零偏 $0.005\,\mathrm{rad/s}$、$\tau_a=2\,\mathrm{s}$ → 零偏贡献 $0.57°$，由结论 6.2 原封不动出现在 $\hat{\alpha}_{\mathrm{kin}}$。

### $\alpha$ 的一维卡尔曼滤波

状态 $x=\alpha$，过程随机游走，两条量测：

$$
\begin{aligned}
z_{\mathrm{kin}}&=\alpha+n_{\mathrm{kin}},&
R_{\mathrm{kin}}&=\sigma_f^{2}/\dot{v}^{2}+\sigma_{\varepsilon}^{2} \\
z_{\mathrm{dyn}}&=\alpha+n_{\mathrm{dyn}},&
R_{\mathrm{dyn}}&\approx\text{常数（模型误差主导）}
\end{aligned}
\tag{16}
$$

$R_{\mathrm{kin}}\propto 1/\dot{v}^{2}$：$\dot{v}\to 0$ 时权重自动归零——命题 4.1 被编码进协方差。简化实现卷给出完整节点代码。

### 联合 EKF

级联结构忽略 $\theta$–$\alpha$ 误差相关性。联合处理：

$$
\mathbf{x}=[\theta,\dot{\theta},v,\alpha]^{T};\quad
\ddot{\theta},\dot{v}\text{ 由 (9) 给出},\ \dot{\alpha}=w_{\alpha}
\tag{17}
$$

$$
h(\mathbf{x}):\quad
\omega_m=\dot{\theta};\ 
f_x=\dot{v}\cos(\theta+\alpha)+\ell\ddot{\theta}-g\sin\theta;\ 
f_z=\dot{v}\sin(\theta+\alpha)-\ell\dot{\theta}^{2}+g\cos\theta;\ 
\omega_{\text{轮}}=v/r
\tag{18}
$$

$\alpha$ 经两条路径进入：量测中的 $\dot{v}\sin(\theta+\alpha)$（瞬态）与过程中的 $Mg\sin\alpha$（稳态）。$\dot{v}=0$ 时量测路径对 $\alpha$ 的雅可比趋于零——若去掉 $\tau$，则 $P_{\alpha\alpha}$ 单调增长（命题 4.1 在滤波器内部的体现）。建议同时增广陀螺零偏 $b_g$（5 维）。

## 误差预算与自检 {#budget level=2 requires=slope_estimation_theory#kf}

### 误差预算（10° 坡典型值）

| 误差源 | 传播路径 | 公式 | 典型量级 |
| --- | --- | --- | --- |
| 陀螺零偏 $b_g$ | $\varepsilon_{ss}\to\hat{\alpha}_{\mathrm{kin}}$ | $b_g\tau_a$（(15)+(12)） | $0.005\times 2\,\mathrm{s}\approx 0.57°$ |
| 加计噪声 $\sigma_f$ | $\hat{\alpha}_{\mathrm{kin}}$ 抖动 | $\sigma_f/|\dot{v}|$ | $0.05/1.0\approx 2.9°$（单样本） |
| 质量误差 $\delta M$ | $\hat{\alpha}_{\mathrm{dyn}}$ 稳态 | (14) | 1% → $0.1°$ |
| 轮半径误差 $\delta r$ | $\hat{\alpha}_{\mathrm{dyn}}$ + 里程计 | (14) | 1% → $0.1°$ 以上 |
| 未辨识摩擦 $c$ | $\hat{\alpha}_{\mathrm{dyn}}$，随 $v$ | (14) 右式 | 平地匀速实验可见 |
| 轮打滑 | $v,\dot{v}$ 双通道失真 | — | 需检测冻结 |

### 三类估计器对照

|  | 运动学通道 | 动力学观测器 | 联合 EKF |
| --- | --- | --- | --- |
| 信息来源 | 量测 (3) | 动力学 (7a) + $\tau$ | 两者 |
| 有效区间 | 仅 $|\dot{v}|$ 大的瞬态 | 全区间，稳态最佳 | 全区间 |
| 需要参数 | 几乎仅 $\ell$ | $M,r,I_w,c$ | 全部 |
| 误差主导 | 姿态误差 $\varepsilon$（一比一） | 参数偏差（相对 1:1） | 取两者较优 |
| 建议角色 | 瞬态修正 | 稳态基准 | 最终形态 |

### 五条自检清单

1. **静态符号**：静止直立应得 $(0,+g)$；手动前倾，$f_x$ 变负、$\omega_m$ 为正。
2. **平地加速**：$\hat{\theta}$ 基本不动，$\theta_{\mathrm{acc}}$ 后偏约 $\dot{v}/g$。验证 (6)。
3. **不可观测性**：坡上定点、断开动力学通道，$\hat{\alpha}$ 应缓慢漂向先验而无法维持（命题 4.1）。
4. **平衡解**：坡上定点，$\tau$ 与 $\theta$ 应满足 (8)（留 10% 参数余量）。
5. **敏感性**：把 $M$ 故意偏 +10%，$\hat{\alpha}_{\mathrm{dyn}}$ 稳态应按 (14) 相对下移 10%。

公式编号对照（与简化实现）：姿态滤波 ↔ (5)(15)，杆臂修正 ↔ (10)，运动学 ↔ (11)，动力学 ↔ (13)，融合 ↔ 一维 KF / §卡尔曼。

---

参数：$r=0.0325\,\mathrm{m}$，$M=0.756\,\mathrm{kg}$，$L\approx\ell\approx 0.0345\,\mathrm{m}$，$I_w\approx 2\times 10^{-5}\,\mathrm{kg\cdot m}^{2}$，$g=9.8$（gz-sim）。前倾 $\theta$ 为正、上坡 $\alpha$ 为正，$f_{z,\text{静止}}=+g$。
