# Pupper 巡检与故障恢复

这个练习延续 Lab 7 的 Pupper 预训练步态和 Lab 8 的机载相机。机器人依次到达两个检查点，拍摄红、蓝标记，再沿路线返回起点。程序把检查结果、导航轨迹和故障恢复事件串成可打开的回放。

## 运行

在 `cs123/exercises` 目录执行。使用课程现有的 Python 环境，首次运行先准备公开步态权重。Linux 默认通过 EGL 渲染，可用 `MUJOCO_GL` 指定其他渲染后端。

```bash
bash shared/rl/fetch_policies.sh
uv run python -m inspection_harness.run --output inspection_harness/portfolio/first-run
```

打开输出目录下的 `index.html`。用下拉列表切换工况和调度模式，播放或拖动时间轴，观察里程计轨迹、相机帧龄和证据提交。每个回合也有独立的 `trace.json` 和原始相机 PNG。输出目录需为空，重复实验请换目录。

```bash
uv run python -m inspection_harness.run --scenario combined --seeds 0 1 2 \
  --output inspection_harness/portfolio/combined
uv run python -m inspection_harness.run --scenario stale --order B_then_A \
  --output inspection_harness/portfolio/reverse-order
```

## 三种任务调度

| 模式 | 任务决策 | 恢复逻辑 |
| --- | --- | --- |
| `fixed` | 固定顺序和规则 | 发现通道封闭时绕行，定位异常时停步等待重新定位，拒绝过期证据并补拍 |
| `step` | 每一步选择下一项技能，并能在通道封闭时选择绕行 | 接受拍摄工具返回的图片，导航时继续采用里程计 |
| `event` | 在任务开始时选择路线访问顺序，执行期间由运行时处理已知事件 | 与固定规则共享恢复逻辑 |

三种模式共享 MuJoCo 步态、导航和视觉识别。默认通过固定输入模拟 `step` 和 `event` 的决策，模型调用计数为零。配置 OpenAI 兼容接口后可以在两组使用同一模型，加入 `--model 模型名` 并从环境提供 `OPENAI_API_KEY` 和可选的 `OPENAI_BASE_URL`。这时访问顺序取决于模型选择，由评分器验证。

## 工况和判分

- 路线阻断场景会放置真实碰撞几何。导航接收的是预定义地图上的通道关闭状态。
- 里程计故障为 x 方向逐步增长的偏差。定位健康监控和重新定位使用从仿真位姿派生的理想化参考。种子改变漂移开始的时刻。
- 图像故障保留上一帧和原时间戳，持续 1.2 秒。恢复过程会等待并尝试不同的拍摄朝向。
- 独立评分器检查真实拍摄位置、访问顺序、图像来源与帧龄、是否回到起点、是否摔倒和障碍接触。任务声称完成而独立校验失败时，计为误报完成。

先对比同一工况下 `fixed` 与 `event` 是否达到相同恢复结果，再比较 `step` 的误报。离线运行比较的是两种执行方式。本练习采用已知路线和理想化定位参考，真机接入需要另外验证定位质量信号、通道状态、停止行为和传感器接口。

## Quaddle 巡检

传入 `--robot quaddle` 使用四舵机 MuJoCo 模型和现有 Quaddle 走停控制器。路线为平地 A→B→终点区域，拍摄由仿真机载相机完成。组合工况注入里程计漂移与旧帧，独立的封路工况在 A 站后停车。Pupper 的路线支持返航和预置绕行，两套场景的完成标准随机器人适配器变化。

```bash
OPENBLAS_NUM_THREADS=1 uv run python -m inspection_harness.run \
  --robot quaddle --seeds 0 1 --output inspection_harness/portfolio/quaddle-first
```
