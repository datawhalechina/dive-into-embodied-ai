---
title: LeRobot Course Notes
description: Curated English study notes based on currently published content from the Hugging Face Robotics Course.
displayed_sidebar: practicesLerobotCourseSidebar
---

import Figure from '@site/src/components/Figure';

# 🤗 Robotics Course Study Notes

<Figure
  caption="Robotics Course Study Notes Cover"
  width={760}>

![Robotics Course Study Notes Cover](@site/docs/practices/robot-arm/data-collection/lerobot-course/figs/banner.webp)

</Figure>

This is a single-file curated set of study notes reorganized from the currently published content of Hugging Face's official `robotics-course`. Rather than stitching the original 11 tutorials end-to-end verbatim, it restructures them along a coherent learning path—trimming repetitive setup, adding chapter transitions, and connecting core concepts, code examples, and methodological threads into a smoother narrative.

The current coverage corresponds to content published in the upstream repository as of April 9, 2026:

- Unit 0: Welcome to the Robotics Course
- Unit 1: Course Introduction
- Unit 2: Classical Robotics

Upstream units planned for reinforcement learning, imitation learning, and foundation models do not yet have published body text in the official repository, so these notes do not include those upcoming chapters.

## Table of Contents \{#目录}

1. [Course Positioning and Study Approach](#课程定位与学习方式)
2. [Why Robot Learning](#为什么是机器人学习)
3. [LeRobot: An End-to-End Robot Learning Toolchain](#lerobot端到端机器人学习工具链)
4. [LeRobotDataset: Why Robot Data Had to Be Redesigned](#lerobotdataset机器人数据为什么必须重新设计)
5. [Using Datasets in Practice](#在实践中使用数据集)
6. [The Big Picture of Classical Robotics](#经典机器人学的总体图景)
7. [Types of Robot Motion](#机器人运动的类型)
8. [Understanding Kinematics from a Planar Manipulator](#从平面机械臂理解运动学)
9. [From Kinematics to Control](#从运动学走向控制)
10. [Why Classical Approaches Hit Bottlenecks](#为什么经典方法会遇到瓶颈)
11. [Why Learning-Based Methods Are Rising](#为什么基于学习的方法会兴起)
12. [What to Learn Next](#下一步应该怎么学)
13. [Self-Check Questions](#学习自测)
14. [Further Resources](#延伸资源)

## Course Positioning and Study Approach \{#课程定位与学习方式}

The goal of this course is to take you from classical robotics to modern learning-based robotics methods—understanding, implementing, and applying machine learning techniques in real robot systems. It is curated from the [Robot Learning Tutorial](https://huggingface.co/spaces/lerobot/robot-learning-tutorial), presented in a more course-structured, community-friendly format.

The entire arc can be summarized in one sentence:

**First understand why robotics is hard, then understand why data-driven methods become essential, and finally learn how to put them into practice with modern tools like LeRobot.**

The course emphasizes hands-on skills rather than staying purely conceptual. After completing the currently published units, you should have built the following mental model:

- How robots learn from data instead of relying entirely on handcrafted rules
- What role LeRobot plays in the robot learning ecosystem
- Why robotics data is fundamentally more complex than standard machine learning data
- Why kinematics and control from classical robotics still matter
- Why classical methods hit scalability and modeling bottlenecks in the real world
- Why learning-based methods naturally emerge as the next step

### Prerequisites \{#先修要求}

Recommended background:

- Basic Python: variables, functions, loops
- Basic familiarity with machine learning helps, though it is not strictly required
- Introductory intuition in linear algebra and calculus is helpful, though not a hard barrier

What matters most is not how strong your background already is, but whether you keep asking: **how does a machine learn to act in the physical world?**

### Recommended Study Pace \{#推荐学习节奏}

If this is your first systematic pass through the course, consider this sequence:

1. Read through the entire set of notes once to build the big picture.
2. On the second pass, focus closely on `LeRobotDataset` and the classical robotics sections.
3. On the third pass, get hands-on with code examples and real datasets.

If you are short on time, prioritize these four parts:

- Why Robot Learning
- LeRobot and LeRobotDataset
- Kinematics and Control
- Limitations of Classical Methods and Motivation for Learning

## Why Robot Learning \{#为什么是机器人学习}

The core idea of robot learning is straightforward: instead of hand-coding every behavior into a controller, let robots improve from data and experience.

In practice, this means robots leverage:

- Video
- Sensor data
- Human demonstrations
- Success/failure feedback

to learn tasks such as grasping, placing, pushing, and walking.

### Why Now \{#为什么偏偏是现在}

Robot learning has accelerated rapidly in recent years primarily because two trends are maturing at the same time:

- Machine learning models have become much better at extracting patterns from complex, high-dimensional data
- Robotics datasets have become far easier to collect, share, and reuse

Classical robotics looked more like "hand-building physics models, state estimation, planning, and control systems"; now we are shifting toward "letting systems learn behaviors and representations directly from data."

### An Intuitive Example \{#一个直观例子}

For a robot arm to learn how to grasp a block, two typical learning routes stand out:

- **Reinforcement Learning**: tries actions on its own, receives rewards based on task progress, and gradually discovers an effective policy
- **Imitation Learning**: observes human or expert demonstrations and directly learns "what to do in this state"

Once scaled up, this paradigm is not limited to a single grasping task—many tasks, and even different robot embodiments, can share the same learning framework.

### Historical Context \{#历史背景}

Robotics has been developing since the 1950s. The first true industrial robot was [Unimate](https://en.wikipedia.org/wiki/Unimate) in 1961. Artificial intelligence and robotics took shape around the same era, yet their deep convergence has really only arrived in recent decades—especially with the rise of robot learning.

### What This Shift Actually Means \{#这场变化到底意味着什么}

Modern robotics research is steadily shifting from "engineers explicitly writing out every module and rule" to "models learning mappings from perception to action from data." Key shifts behind this include:

- Robots can increasingly learn directly from multimodal sensors such as vision, touch, and audio
- Systems no longer depend entirely on a perfect analytical world model
- Large-scale open datasets are beginning to pay real dividends
- Methods are converging toward the foundation-model trajectory seen in GPT and CLIP

The single most important mindset shift here is:

> Robotics is no longer just "constructing one exact control solution," but increasingly "enabling a system to learn sufficiently robust, transferable behaviors from experience."

## LeRobot: An End-to-End Robot Learning Toolchain \{#lerobot端到端机器人学习工具链}

Once you accept the premise that "robots should learn from data," the next question is: what tools should we use?

Throughout the course, the answer is **LeRobot**.

<Figure
  caption="LeRobot is not an isolated utility—it connects robot interfacing, data, training, and deployment into one unified pipeline."
  width={720}>

![LeRobot is not an isolated utility—it connects robot interfacing, data, training, and deployment into one unified pipeline.](@site/docs/practices/robot-arm/data-collection/lerobot-course/figs/ch1-lerobot-figure1.webp)

</Figure>

LeRobot is an open-source robot learning library released by Hugging Face. You can think of it as a vertically integrated toolchain:

- Connects downward to physical robots
- Trains modern learning algorithms upward
- Handles complex robotics data uniformly in the middle
- Integrates naturally with PyTorch and the Hugging Face ecosystem

### LeRobot Is More Than Just "a Library" \{#lerobot-的价值不只是一个库}

LeRobot is built around several crucial design goals:

- Provide a unified robot interface, lowering the cost of supporting new platforms
- Process multimodal robotics data in a standardized format
- Implement state-of-the-art robot learning algorithms rather than offering only low-level bindings
- Connect training, evaluation, and deployment into one workflow instead of fragmenting them

That is why LeRobot feels closer to an "end-to-end robot learning platform" than a traditional single-purpose utility.

### Why It Is Well Suited for Learning Robotics \{#为什么它很适合学习机器人}

One of the biggest barriers in robotics research and engineering is system fragmentation. Real-robot control, data collection, model training, and policy deployment are often scattered across incompatible scripts, interfaces, and team workflows. LeRobot's value lies in pulling these pieces into a single coherent workflow.

Platforms currently supported by LeRobot include accessible hardware options such as:

- SO-100 / SO-101
- ALOHA / ALOHA-2

This also reflects an encouraging shift: robotics research is no longer restricted to expensive industrial platforms—low-cost, reproducible, open-source hardware is rapidly broadening who can participate.

### Decoupling Planning from Execution \{#规划与执行的分离}

A key engineering principle in LeRobot is separating "deciding what to do" from "actually executing actions." On real robots, this is critical because real-time control is highly latency-sensitive—even a few extra milliseconds of delay can degrade control stability and task success.

For that reason, LeRobot focuses not only on training models, but on ensuring policies actually run reliably on physical robots.

### Fastest Way to Get Started \{#最快上手方式}

To try it out quickly, install:

```bash
pip install lerobot
```

Then follow the official documentation and examples to step through data loading, training, and deployment.

## LeRobotDataset: Why Robot Data Had to Be Redesigned \{#lerobotdataset机器人数据为什么必须重新设计}

One of the best ways to understand LeRobot is to understand **LeRobotDataset** first.

Robotics data is in a completely different league from image classification or text datasets. Conventional machine learning datasets often pair one sample with one label, whereas robot data is inherently more complex because it combines all four of these properties:

- **Multimodal**: images, joint states, actions, tactile readings, and language instructions may appear together
- **Temporal**: the meaning of the current frame usually depends on surrounding frames
- **Episodic**: samples are not i.i.d.—they are organized into trajectories or episodes
- **High-dimensional**: there may be multiple camera views, many joints, and multiple state streams

Simply shoehorning robotics data into standard image-dataset formats therefore breaks down quickly.

<Figure
  caption="A single robot data sample often bundles images, states, actions, and task metadata together—making it far more complex than ordinary ML data."
  width={720}>

![A single robot data sample often bundles images, states, actions, and task metadata together—making it far more complex than ordinary ML data.](@site/docs/practices/robot-arm/data-collection/lerobot-course/figs/item-from-dataset.webp)

</Figure>

### What LeRobotDataset Actually Solves \{#lerobotdataset-到底解决了什么}

LeRobotDataset aims to provide a unified standard so data generated across different robots, tasks, and collection setups can be organized and read consistently.

It directly addresses:

- How multimodal streams are synchronized
- How video and sensor logs are stored efficiently
- How episode boundaries are represented
- How large-scale datasets are loaded without exhausting disk or RAM
- How data integrates cleanly into PyTorch and the Hugging Face ecosystem

### Three Core Components of the Format \{#这套格式的三大组成}

On-disk organization in LeRobotDataset boils down to three layers:

1. **Tabular Data**
   Stores low-dimensional, high-frequency streams such as joint states and actions in an efficient, memory-mappable format.

2. **Visual Data**
   Large numbers of image frames are concatenated and encoded into MP4 files rather than storing every single frame as an individual image file.

3. **Metadata**
   Stores schemas, frame rates, normalization statistics, episode boundaries, and task-description mappings in JSON/JSONL structures.

A central design principle here is: **decouple on-disk storage layout from the user-facing API.**

Disk layout optimizes for storage efficiency and scale, while users simply want clean, intuitive tensors ready for training.

### Why Multiple Episodes Are Packed into Large Files \{#为什么要把多个-episode-合并到大文件里}

Once robotics datasets grow large, they immediately hit the "small-files disaster." If a million-episode dataset stores every episode and every frame as separate files, filesystems grind to a halt.

LeRobotDataset solves this by:

- Packing multiple episodes together into shared Parquet files and MP4 video files
- Using metadata as an index to locate exact episode boundaries and offsets

In effect, the metadata acts like a lightweight database index.

### Recommended Order to Inspect a Dataset \{#你应该按什么顺序理解一个数据集}

When opening a `LeRobotDataset` for the first time, inspect files in this order:

1. Start with `meta/info.json`
2. Next check `meta/stats.json`
3. Then inspect `meta/tasks.jsonl`
4. Open a sample `data/*` Parquet file
5. Finally inspect `videos/*`

This builds structural intuition far faster than browsing raw directories blindly.

## Using Datasets in Practice \{#在实践中使用数据集}

Once you understand the format, the next step is using it.

A core advantage of `LeRobotDataset` is that a single line of code loads any dataset following the standard format:

```python
from lerobot.datasets.lerobot_dataset import LeRobotDataset

dataset = LeRobotDataset("lerobot/svla_so101_pickplace")
sample = dataset[100]
```

### Why Robot Learning Frequently Needs Temporal Windows \{#为什么机器人学习经常需要时间窗口}

Robot decision-making rarely depends on "the current frame alone." In a grasping task, for example, the system often needs the preceding frames to infer whether an object is moving, whether the gripper is closing in, and whether the motion should continue.

`LeRobotDataset` therefore provides `delta_timestamps`, letting you explicitly declare which relative time offsets you want.

For example:

- `[-0.2, -0.1, 0.0]` retrieves observations from 200 ms ago, 100 ms ago, and the current frame
- `[0.0, 0.1, 0.2, 0.3]` retrieves the current action plus several future actions

This makes it straightforward to construct:

- Observation histories
- Action sequences
- Action chunking targets for behavior cloning

<Figure
  caption="Temporal windows fetch multiple surrounding observation and action frames around a timestamp, which is especially important for robot policy learning."
  width={640}>

![Temporal windows fetch multiple surrounding observation and action frames around a timestamp, which is especially important for robot policy learning.](@site/docs/practices/robot-arm/data-collection/lerobot-course/figs/streaming-multiple-frames.webp)

</Figure>

### Three Typical Usage Patterns \{#三种典型用法}

#### 1. Basic Behavior Cloning \{#1-基础行为克隆}

```python
delta_timestamps = {
    "observation.images.up": [0.0],
    "action": [0.0]
}

dataset = LeRobotDataset(
    "lerobot/svla_so101_pickplace",
    delta_timestamps=delta_timestamps
)
```

Ideal when starting out with the simplest "predict current action from current observation" baseline.

#### 2. Using Observation History \{#2-利用历史观测}

```python
delta_timestamps = {
    "observation.images.up": [-0.2, -0.1, 0.0],
    "action": [0.0]
}

dataset = LeRobotDataset(
    "lerobot/svla_so101_pickplace",
    delta_timestamps=delta_timestamps
)

sample = dataset[100]
# Images shape: [3, C, H, W]
# Action shape: [action_dim]
```

Suited for policies that use short-term recent context when making decisions.

#### 3. Action Chunking Prediction \{#3-动作分块预测}

```python
delta_timestamps = {
    "observation.images.up": [-0.1, 0.0],
    "action": [0.0, 0.1, 0.2, 0.3]
}

dataset = LeRobotDataset(
    "lerobot/svla_so101_pickplace",
    delta_timestamps=delta_timestamps
)

sample = dataset[100]
# Images shape: [2, C, H, W]
# Action shape: [4, action_dim]
```

Well suited to modern policy learning methods, because predicting a chunk of future actions typically yields smoother control.

### How Boundary Frames Are Handled \{#边界帧怎么处理}

If a requested temporal window crosses the start or end of an episode, `LeRobotDataset` automatically pads missing frames and usually returns a corresponding mask telling you which frames are real and which are padded.

That lets you focus on model design instead of getting bogged down in time-series boundary edge cases.

### Loading Large Datasets: Download vs. Streaming \{#大数据集怎么读下载-vs-流式}

If you have ample local disk and will train repeatedly, downloading locally is the most direct choice.  
If disk space is tight or you only want quick exploration, streaming mode fits better.

#### Download Mode \{#下载模式}

```python
from lerobot.datasets.lerobot_dataset import LeRobotDataset

dataset = LeRobotDataset("lerobot/svla_so101_pickplace")
sample = dataset[100]
```

#### Streaming Mode \{#流式模式}

```python
from lerobot.datasets.streaming_dataset import StreamingLeRobotDataset

streaming_dataset = StreamingLeRobotDataset(
    "lerobot/svla_so101_pickplace",
    delta_timestamps=delta_timestamps
)

sample = streaming_dataset[100]
```

The benefits of streaming include:

- Saving local disk storage
- Rapidly switching and testing across multiple datasets
- Fitting cloud-based training setups

provided your network connection is sufficiently stable.

### Connecting to a PyTorch DataLoader \{#接入-pytorch-dataloader}

When training begins, the standard pattern is wrapping the dataset in `torch.utils.data.DataLoader`:

```python
import torch
from torch.utils.data import DataLoader

dataloader = DataLoader(
    dataset,
    batch_size=16,
    shuffle=True,
    num_workers=4
)

device = torch.device("cuda" if torch.cuda.is_available() else "cpu")

for batch in dataloader:
    observations = batch["observation.state"].to(device)
    actions = batch["action"].to(device)
    images = batch["observation.images.up"].to(device)

    # loss = model(observations, images, actions)
    # loss.backward()
    # optimizer.step()
```

The code itself is simple, yet it hides substantial engineering complexity underneath:

- Multimodal synchronization
- Temporal-window extraction
- Video-to-state alignment
- Large-scale data loading

That is why `LeRobotDataset` matters not merely because "it can read data," but because it turns robot data handling from heavy custom plumbing into a standard workflow.

## The Big Picture of Classical Robotics \{#经典机器人学的总体图景}

After understanding data and tooling, appreciating why robot learning took off requires stepping back into classical robotics itself.

Robot motion generation methods fall broadly into three categories:

- **Explicit methods (model- / dynamics-based)**
- **Implicit methods (learning-based)**
- **Hybrid methods**

<Figure
  caption="Robot motion generation approaches span a spectrum from explicit analytical models to implicit learned policies, with many hybrid architectures in between."
  width={720}>

![Robot motion generation approaches span a spectrum from explicit analytical models to implicit learned policies, with many hybrid architectures in between.](@site/docs/practices/robot-arm/data-collection/lerobot-course/figs/ch2-approaches.webp)

</Figure>

### Explicit Methods \{#显式方法}

Explicit methods rely on handcrafted physical models, control equations, and constraint formulations. They excel when:

- Environments are structured and controllable
- Physical models are accurate
- Task structures are stable
- Safety and interpretability requirements are high

Classical control, PID, MPC, and trajectory optimization belong to this lineage.

### Implicit Methods \{#隐式方法}

Implicit methods do not attempt to write down every rule analytically; instead, models learn patterns directly from data. They become compelling when:

- Environments are complex and hard to model
- Inputs are high-dimensional and multimodal
- Cross-task transfer is desired
- Sufficient data exists to support training

Reinforcement learning, imitation learning, and neural policies sit in this direction.

### Hybrid Methods \{#混合方法}

Many of the most promising real-world systems are neither "purely classical" nor "purely learned," but combine both:

- Using control theory to enforce safety constraints
- Using learned models for perception and policy generalization

Understanding classical robotics is therefore not about going backward—it equips you to build stronger hybrid systems.

## Types of Robot Motion \{#机器人运动的类型}

Viewed from the task perspective, most robotics problems fall into one of three categories:

<Figure
  caption="From tabletop robot arms to quadrupeds, wheeled bases, and humanoids, different hardware platforms naturally suit different motion tasks."
  width={720}>

![From tabletop robot arms to quadrupeds, wheeled bases, and humanoids, different hardware platforms naturally suit different motion tasks.](@site/docs/practices/robot-arm/data-collection/lerobot-course/figs/ch2-platforms.webp)

</Figure>

### 1. Manipulation \{#1-manipulation操作}

The robot alters the world while its own base stays largely fixed. Typical tasks include:

- Grasping
- Placing
- Assembly
- Tool use

Typical platform: robot arms.

### 2. Locomotion \{#2-locomotion移动}

The robot changes its own position in space. Typical tasks include:

- Wheeled navigation
- Autonomous driving
- Bipedal or quadrupedal walking

Typical platforms: mobile bases, legged robots, and autonomous vehicles.

### 3. Mobile Manipulation \{#3-mobile-manipulation移动操作}

The robot both moves itself and manipulates its surroundings. Coordinating mobile bases and manipulators simultaneously makes this markedly harder.

### A Quick Rule of Thumb \{#一个快速判断法}

Ask yourself: **what is primarily changing?**

- The world changes: closer to manipulation
- The robot's position changes: closer to locomotion
- Both change with tight coupling: likely mobile manipulation

This taxonomy does more than label tasks—it directly shapes:

- Which observation modalities you should record
- Which action space you should predict
- How you should evaluate policies

<Figure
  caption="Low-cost platforms like SO-100 are lowering the entry barrier to robot learning, letting far more people experiment hands-on."
  width={420}>

![Low-cost platforms like SO-100 are lowering the entry barrier to robot learning, letting far more people experiment hands-on.](@site/docs/practices/robot-arm/data-collection/lerobot-course/figs/ch2-cost-accessibility.webp)

</Figure>

## Understanding Kinematics from a Planar Manipulator \{#从平面机械臂理解运动学}

Now we enter the most foundational and crucial layer of classical robotics: kinematics.

To avoid getting bogged down in complex 3D mechanisms right away, we use a simplified version of SO-100—compressing it into a 2-DoF planar manipulator operating in 2D.

<Figure
  caption="Simplifying a real robot arm into a 2D planar model is one of the clearest and most effective ways to build kinematics intuition."
  width={640}>

![Simplifying a real robot arm into a 2D planar model is one of the clearest and most effective ways to build kinematics intuition.](@site/docs/practices/robot-arm/data-collection/lerobot-course/figs/ch2-so100-to-planar-manipulator.webp)

</Figure>

Suppose this simplified robot has:

- Two joint angles: $\theta_1$, $\theta_2$
- Two equal-length links: both of length `l`
- Configuration: `q = [θ₁, θ₂]`

### Forward Kinematics (FK) \{#正向运动学-fk}

FK answers the question:

> Given the joint angles, where is the end-effector?

In this 2D example:

$$p(q) = \begin{pmatrix} l \cos(\theta_1) + l \cos(\theta_1 + \theta_2) \\ l \sin(\theta_1) + l \sin(\theta_1 + \theta_2) \end{pmatrix}$$

This formula simply adds the two link vectors head-to-tail.  
FK is typically characterized by being: **unambiguous in direction and direct to compute.**

### Inverse Kinematics (IK) \{#逆向运动学-ik}

IK asks the opposite question:

> Given a target end-effector position, what joint configuration reaches it?

That means solving:

$$p(q) = p^*$$

More generally, IK is formulated as an optimization problem:

$$\min_{q \in \mathcal{Q}} \|p(q) - p^*\|_2^2$$

### Why IK Quickly Becomes Difficult \{#为什么-ik-很快就会变难}

Even with only two degrees of freedom, IK already runs into these challenges:

- A single end-effector position can correspond to multiple valid joint solutions
- The equations are nonlinear
- Joints have physical limits
- Obstacles may occupy the workspace
- Some target points are physically unreachable

You can summarize the difference between FK and IK in one line:

- **FK is like direct evaluation**
- **IK is like constrained search**

Once you move to real multi-DoF robot scenes, IK difficulty escalates rapidly.

<figure className="doc-figure">
  <div className="doc-figure-grid doc-figure-grid--3">

![Planar manipulator moving freely](@site/docs/practices/robot-arm/data-collection/lerobot-course/figs/ch2-planar-manipulator-free.webp)

![Planar manipulator with floor constraint](@site/docs/practices/robot-arm/data-collection/lerobot-course/figs/ch2-planar-manipulator-floor.webp)

![Planar manipulator with obstacle constraint](@site/docs/practices/robot-arm/data-collection/lerobot-course/figs/ch2-planar-manipulator-floor-shelf.webp)

  </div>
  <figcaption>Once floor, obstacle, and joint constraints are added to the same arm, the feasible IK solution space rapidly becomes complex.</figcaption>
</figure>

## From Kinematics to Control \{#从运动学走向控制}

If solving position IK directly is too hard, a natural idea is: instead of solving for positions immediately, solve for **velocities**.

That brings us to differential kinematics.

### Role of the Jacobian \{#jacobian-的作用}

Let `J(q)` be the Jacobian of forward kinematics with respect to configuration `q`; then:

$$\dot{p} = J(q)\dot{q}$$

This states that:

- Joint velocities `\dot{q}` determine end-effector velocity `\dot{p}`
- We can steer smoothly toward a goal by controlling velocity rather than solving the full nonlinear pose problem in one shot

### Differential Inverse Kinematics \{#微分逆运动学}

Given a desired end-effector velocity `\dot{p}^*`, a standard solution is:

$$\dot{q} = J(q)^+ \dot{p}^*$$

where `J(q)^+` is the Moore-Penrose pseudoinverse.

This approach is valuable because it is:

- More flexible than solving position IK directly
- Naturally suited to continuous control
- Easy to turn into closed-loop tracking

### Why Feedback Is Still Required \{#为什么还要加反馈}

Even with the exact Jacobian, the real world still introduces:

- Modeling errors
- Sensor noise
- Contact disturbances
- Dynamic obstacles

Open-loop control alone is therefore rarely enough—a feedback term must be added. A canonical form is:

$$\dot{q} = J(q)^+(\dot{p}^* + k_p \Delta p)$$

where:

- `\Delta p = p^* - p(q)` is the position tracking error
- `k_p` is the proportional gain

In other words, the controller simultaneously tracks the target velocity and continuously corrects residual position error.

<Figure
  caption="Once dynamic obstacles appear in the environment, open-loop control is no longer sufficient—closed-loop feedback is essential for continuous correction."
  width={720}>

![Once dynamic obstacles appear in the environment, open-loop control is no longer sufficient—closed-loop feedback is essential for continuous correction.](@site/docs/practices/robot-arm/data-collection/lerobot-course/figs/ch2-planar-manipulator-floor-box.webp)

</Figure>

### Why This Family of Methods Works Well in Engineering \{#这类方法为什么在工程上有效}

Because it decomposes control into manageable pieces:

- Geometry is captured cleanly by FK / the Jacobian
- Real-time motion is expressed via velocity control
- Stability is reinforced through closed-loop feedback

That is why classical robotics has remained so effective across industrial automation for decades.

## Why Classical Approaches Hit Bottlenecks \{#为什么经典方法会遇到瓶颈}

If classical methods already power so many robotic systems, why pivot toward learning?

Because as soon as tasks enter complex, unstructured, open-world environments, classical pipelines expose four fundamental bottlenecks.

<Figure
  caption="Integration, scalability, modeling limits, and unused data trends are the four main fronts where classical robotics stalls in open-world settings."
  width={720}>

![Integration, scalability, modeling limits, and unused data trends are the four main fronts where classical robotics stalls in open-world settings.](@site/docs/practices/robot-arm/data-collection/lerobot-course/figs/ch2-classical-limitations.webp)

</Figure>

### 1. Integration Challenges \{#1-集成挑战}

Classical robot systems are typically assembled as a modular stack:

```text
Perception → State Estimation → Planning → Control → Execution
```

Every module may be well engineered in isolation, yet chaining them together creates systemic fragility:

- Module interfaces are rigid and costly to refactor
- Upstream estimation errors cascade downstream
- Failure in one local module can bring down overall performance

### 2. Limited Scalability \{#2-扩展性有限}

Classical methods thrive on compact, hand-engineered state representations.  
Facing the high-dimensional inputs common on modern robots, however, they struggle to scale:

- RGB images
- Depth maps
- Tactile signals
- Audio
- Language conditioning

Combining multiple modalities, multiple tasks, and multiple embodiments causes manual engineering effort to explode.

### 3. Modeling Limitations \{#3-建模局限}

The hardest phenomena in the physical world are precisely those that resist analytical modeling:

- Contact
- Friction
- Compliance
- Deformable objects
- Dynamic environments

And yet robots must interact head-on with exactly these phenomena.

### 4. Wasted Data Trends \{#4-数据趋势被浪费}

One of the defining shifts in modern robotics is the rapid growth of open datasets.  
A pipeline that cannot leverage data leaves the era's strongest new scaling resource on the table.

The limitation of classical robotics is therefore not that it is "useless," but rather:

> In complex open worlds, manual analytical modeling becomes increasingly difficult to scale on its own.

## Why Learning-Based Methods Are Rising \{#为什么基于学习的方法会兴起}

Viewed against those four bottlenecks, learning-based robotics is not a fashionable substitute—it is a structurally natural response.

<Figure
  caption="The contrast between traditional modular pipelines and learned perception-to-action pathways lies at the heart of this paradigm shift."
  width={720}>

![The contrast between traditional modular pipelines and learned perception-to-action pathways lies at the heart of this paradigm shift.](@site/docs/practices/robot-arm/data-collection/lerobot-course/figs/classical-vs-robot-learning.webp)

</Figure>

### Direct Advantages of Learning-Based Approaches \{#学习方法带来的直接优势}

#### 1. Perception and Control Can Be Coupled More Tightly \{#1-感知与控制可以更紧地耦合}

Learned models can map directly from raw sensor inputs to actions or policy representations without rigid, manually split intermediate bottlenecks.

#### 2. Easier Handling of High-Dimensional Multimodal Inputs \{#2-更容易处理高维多模态输入}

Neural networks naturally process images, language, and tactile streams—an essential capability for unstructured environments.

#### 3. Better Opportunity to Generalize Across Tasks and Robots \{#3-更有机会跨任务跨机器人泛化}

With appropriate data and representations, a single model can share knowledge across multiple tasks or diverse robot platforms.

#### 4. Performance Can Continue Scaling with Data and Compute \{#4-性能可以随着数据和算力继续扩大}

Classical improvements often depend on domain experts crafting finer models; learning-based approaches can keep scaling along the "more data + larger models + more compute" curve.

### Yet This Does Not Mean "Classical Is Dead" \{#但这不是经典已死}

Crucially, the course does not claim that "traditional methods are all wrong."  
The more accurate takeaway is:

- Classical methods provide essential mathematical and control foundations
- Learning methods provide new capacity for handling complexity and scale
- The strongest systems will likely combine both

What this course really aims to build is not dogma, but engineering judgment:

**Which problems suit classical methods, which demand learning, and where the two should be combined in a hybrid system.**

## What to Learn Next \{#下一步应该怎么学}

Although later official units do not yet have published body text, the current curriculum already points clearly toward the upcoming progression.

### 1. Reinforcement Learning \{#1-强化学习}

You will dive deeper into:

- How rewards are designed
- How trial-and-error interaction drives policy improvement
- Why sample efficiency is a central bottleneck in robotics RL

### 2. Imitation Learning \{#2-模仿学习}

You will dive deeper into:

- How to learn policies from human demonstrations
- Why behavior cloning is one of the most practical entry points in robotics
- Why distribution shift is a critical challenge at deployment

### 3. Foundation Models and Generalist Robots \{#3-基础模型与通用机器人}

You will dive deeper into:

- How multi-task learning enables cross-task knowledge sharing
- How language-conditioned policies follow instructions
- How large models and large datasets are expanding robot system capabilities

### The Best First Project to Build Right Now \{#现在最适合做的第一个项目}

If you are ready to transition from theory to hands-on practice, a great starting point is:

**Build a small pick-and-place imitation learning task with `LeRobotDataset`.**

Its advantages are:

- Complete closed loop: data, training, and evaluation in one pass
- No need to engineer a custom reward function
- Does not strictly require setting up a simulator first
- Builds clean end-to-end intuition for the "data-to-action" workflow

When you are ready to bring this workflow onto a physical tabletop arm, continue directly with the [SO-101 + LeRobot hardware tutorial](/docs/practices/robot-arm/data-collection/so101-lerobot-real) (walking step-by-step through power safety isolation, `udev` serial binding, servo ID setup, leader–follower calibration, V4L2 fixed camera exposure, five-step recording QA, replay, and ACT / SmolVLA preflight checks), and pair it with [Imitation Learning in Practice: Embodied Data Flywheel and Open Benchmarks](/docs/practices/robot-arm/imitation-learning/placeholder) to set up reproducible group splits and evaluation templates.

## Self-Check Questions \{#学习自测}

Use these questions to test yourself after reading the notes. They are not rote memorization prompts—they check structural understanding:

1. What is the fundamental difference between robot learning and traditional "handcrafted controllers"?
2. Why cannot robotics data simply reuse standard image-classification dataset formats?
3. What distinguishes LeRobot from an ordinary robotics code repository?
4. Why is `delta_timestamps` especially important for robot learning?
5. Why is Forward Kinematics (FK) typically easier than Inverse Kinematics (IK)?
6. What role does the Jacobian play in differential kinematics?
7. Why is closed-loop feedback indispensable for controlling real physical robots?
8. What are the four core bottlenecks classical robotics encounters in open-world environments?
9. Why does the growth of open robotics datasets naturally motivate learning-based methods?
10. Why are the most promising future systems likely hybrid architectures rather than purely classical or purely learned?

If you can answer these clearly without looking back at the text, you have mastered the core spine of the current course.

## Further Resources \{#延伸资源}

For deeper study, prioritize these resources:

- [LeRobot Official Documentation](https://huggingface.co/docs/lerobot)
- [LeRobot GitHub Repository](https://github.com/huggingface/lerobot)
- [Robot Learning Tutorial](https://huggingface.co/spaces/lerobot/robot-learning-tutorial)
- [Robotics Course Community Discussions](https://huggingface.co/spaces/robotics-course/README/discussions)

If you want deeper foundations in classical robotics:

- [Modern Robotics](http://hades.mech.northwestern.edu/index.php/Modern_Robotics)
- [Feedback Systems](http://www.cds.caltech.edu/~murray/amwiki/index.php/Main_Page)

If you want to explore representative learning-based papers mentioned in the course:

- [RT-1](https://huggingface.co/papers/2212.06817)
- [RT-2](https://huggingface.co/papers/2307.15818)
- [Diffusion Policy](https://huggingface.co/papers/2303.04137)
- [Open X-Embodiment](https://huggingface.co/papers/2310.08864)
