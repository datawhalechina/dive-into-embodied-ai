import {hubText} from './messages';

export type HardwareTier = 'browser' | 'cpu' | 'gpu' | 'real';
export type TopicTag =
  | 'rua'
  | 'vla'
  | 'rl'
  | 'world-model'
  | 'humanoid'
  | 'quadruped'
  | 'arm'
  | 'mobile-manipulation';

export const HARDWARE_TIERS: HardwareTier[] = ['browser', 'cpu', 'gpu', 'real'];
export const TOPIC_TAGS: TopicTag[] = [
  'rua',
  'vla',
  'rl',
  'world-model',
  'humanoid',
  'quadruped',
  'arm',
  'mobile-manipulation',
];

export type SubCourse = {
  title: string;
  to: string;
};

export type Course = {
  title: string;
  to: string;
  description?: string;
  tags?: string;
  meta?: string;
  tone?: 'free' | 'gpu' | 'real';
  hardware: HardwareTier[];
  topics: TopicTag[];
  interactive?: boolean;
  hasCode?: boolean;
  children?: SubCourse[];
};

export type PracticeGroup = {id: string; title: string; lead: string; description: string; overview: string; image: string; alt: string; courses: Course[]};
export type FoundationGroup = {id: string; title: string; lead: string; description: string; project: string; courses: Course[]};

// Grounding sources for hardware / interactive / hasCode annotations:
// - simulation/models.json: quaddle, go2, g1, h1, h1-2, pupper-v3, microduck
// - In-repo interactive demos: src/pages/cs123/{pd,fk,ik}-playground.jsx,
//   src/components/QuaddleSimulator, src/components/docs/practices/MicroDuckLesson,
//   src/components/docs/practices/RuaSafetyPlayground,
//   src/components/docs/practices/LipmBalancePlayground,
//   src/components/docs/practices/BimanualImpedancePlayground,
//   src/components/docs/practices/VlnTopoPlayground,
//   src/components/docs/practices/MpcNavPlayground,
//   src/components/docs/practices/WholeBodyIkPlayground,
//   src/components/docs/practices/RekepConstraintPlayground,
//   src/components/docs/practices/SafetyEnvelopePlayground,
//   src/components/docs/practices/CbfSafetyFilterPlayground,
//   src/components/docs/practices/AsyncRuaLatencyPlayground,
//   src/components/docs/practices/SysidActuatorPlayground,
//   src/components/docs/foundations/vla/ActionChunkingPlayground,
//   src/components/docs/foundations/vla/TriRateTimelinePlayground,
//   src/components/docs/tutorial/simulation/gymnasium/CartPolePyodide,
//   src/components/docs/tutorial/rl/dqn/DqnViz,
//   src/pages/perception/sensor-calibration-playground.jsx
// - Verified codes/ directories under codes/practices/** and codes/foundations/**
//   (incl. rua-mcp-sandbox, rekep-constraint-sandbox, safety-envelope-sandbox,
//   cbf-safety-filter-sandbox, async-rua-latency-sandbox, conformal-abstention-sandbox,
//   bimanual-impedance-sandbox, deformable-cloth-sandbox, vln-topo-sandbox, mpc-nav-sandbox,
//   sensor-sync-calib-sandbox, whole-body-ik-sandbox, lipm-capture-point-sandbox,
//   sysid-actuator-sandbox, servo-gait-cmaes, and codes/practices/vla/{act,quaddle-data,recap})

export function practiceGroups(): PracticeGroup[] {
  const t = hubText();
  return [
    {id: 'quadruped', title: t.quadruped, lead: t.quadrupedLead, description: t.quadrupedDescription,
      overview: '/docs/practices/quadruped/placeholder', image: '/img/pupper-poster.webp', alt: t.pupperAlt,
      courses: [
        {title: t.cs123, to: '/docs/practices/quadruped/cs123/intro', description: t.cs123Description, tags: 'MuJoCo · PD · PPO', meta: t.metaIntroCpu, tone: 'free', hardware: ['browser', 'cpu'], topics: ['quadruped', 'rl'], interactive: true, hasCode: true},
        {title: t.quaddle, to: '/docs/practices/quadruped/quaddle-mujoco', description: t.quaddleDescription, tags: 'MuJoCo · PPO · SmolVLA · Harness', meta: t.metaIntroCpu, tone: 'free', hardware: ['browser', 'cpu', 'gpu', 'real'], topics: ['quadruped', 'rl', 'vla', 'rua'], interactive: true, hasCode: true},
        {title: 'petoi at family', to: '/docs/practices/quadruped/petoi-at-family', description: t.petoiFamilyDescription, tags: 'MuJoCo · VPR · PnP', meta: t.metaGuide, tone: 'free', hardware: ['cpu', 'real'], topics: ['quadruped', 'mobile-manipulation']},
        {title: t.go2Mjx, to: '/docs/practices/amd/unitree-rl-mjx', description: t.go2MjxDescription, tags: 'MJX · JAX · Sim2Sim', meta: t.metaGpuRocm, tone: 'gpu', hardware: ['browser', 'gpu'], topics: ['quadruped', 'rl'], interactive: true, hasCode: true},
        {title: t.sim2sim, to: '/docs/practices/quadruped/sim2sim/placeholder', description: t.sim2simDescription, meta: t.metaGuide, tone: 'free', hardware: ['cpu'], topics: ['quadruped', 'humanoid', 'rl']},
        {title: t.sim2real, to: '/docs/practices/quadruped/sim2real-guide/placeholder', description: t.sim2realDescription, meta: t.metaRealGuide, tone: 'real', hardware: ['real'], topics: ['quadruped', 'rl']},
        {title: t.sysidSandbox, to: '/docs/practices/quadruped/sim2real-guide/sysid-sandbox', description: t.sysidSandboxDescription, tags: 'QDD · ZOH · Ridge · 10 Tests', meta: t.metaBrowser, tone: 'free', hardware: ['browser', 'cpu'], topics: ['quadruped'], interactive: true, hasCode: true},
      ]},
    {id: 'humanoid', title: t.humanoid, lead: t.humanoidLead, description: t.humanoidDescription,
      overview: '/docs/practices/humanoid/placeholder', image: '/img/unitree-g1-poster.webp', alt: t.g1Alt,
      courses: [
        {title: t.g1, to: '/docs/practices/humanoid/unitree-g1', description: t.g1Description, tags: 'G1 · LSTM · Sim2Sim', meta: t.metaAdvGpu, tone: 'gpu', hardware: ['browser', 'gpu'], topics: ['humanoid', 'rl'], interactive: true, hasCode: true},
        {title: t.microduck, to: '/docs/practices/humanoid/microduck-rl', description: t.microduckDescription, tags: 'MuJoCo Warp · PPO', meta: t.metaGpuRocm, tone: 'gpu', hardware: ['browser', 'gpu'], topics: ['humanoid', 'rl'], interactive: true, hasCode: true},
        {title: t.flamingo, to: '/docs/practices/humanoid/flamingo-isaaclab/intro', description: t.flamingoDescription, tags: 'Isaac Lab · CaT', meta: t.metaAdvGpu, tone: 'gpu', hardware: ['cpu', 'gpu'], topics: ['humanoid', 'rl']},
        {title: t.wall, to: '/docs/practices/humanoid/microduck-rl/wall-curriculum', description: t.wallDescription, meta: t.metaAdvGpu, tone: 'gpu', hardware: ['gpu'], topics: ['humanoid', 'rl'], hasCode: true},
        {title: t.balanceControl, to: '/docs/practices/humanoid/balance-control/placeholder', description: t.balanceControlDescription, meta: t.metaBrowser, tone: 'free', hardware: ['browser'], topics: ['humanoid'], interactive: true},
        {title: t.lipmSandbox, to: '/docs/practices/humanoid/balance-control/lipm-sandbox', description: t.lipmSandboxDescription, tags: 'LIPM · DCM · 12 Tests', meta: t.metaBrowser, tone: 'free', hardware: ['browser', 'cpu'], topics: ['humanoid'], interactive: true, hasCode: true},
        {title: t.motionTracking, to: '/docs/practices/humanoid/motion-tracking/placeholder', description: t.motionTrackingDescription, meta: t.metaGuide, tone: 'free', hardware: ['cpu'], topics: ['humanoid', 'rl']},
        {title: t.wbcFoundation, to: '/docs/practices/humanoid/motion-tracking/wbc-foundation-models', description: t.wbcFoundationDescription, tags: 'HOVER · ExBody2 · ASAP · SONIC', meta: t.metaGuide, tone: 'free', hardware: ['cpu'], topics: ['humanoid', 'vla', 'rl']},
        {title: t.wholeBodyTeleopHoi, to: '/docs/practices/humanoid/motion-tracking/whole-body-teleop-and-hoi', description: t.wholeBodyTeleopHoiDescription, tags: 'OmniH2O · TWIST2 · AMO · CLONE · HDMI', meta: t.metaGuide, tone: 'free', hardware: ['cpu'], topics: ['humanoid', 'vla', 'rl']},
        {title: t.agileParkour, to: '/docs/practices/humanoid/motion-tracking/agile-parkour-and-compliance', description: t.agileParkourDescription, tags: 'Extreme Parkour · PHP · PBHC · GentleHumanoid', meta: t.metaGuide, tone: 'free', hardware: ['gpu', 'real'], topics: ['humanoid', 'rl']},
        {title: t.taskPlanning, to: '/docs/practices/humanoid/task-planning-demo/placeholder', description: t.taskPlanningDescription, meta: t.metaGuide, tone: 'free', hardware: ['cpu'], topics: ['humanoid', 'rua', 'vla']},
        {title: t.experiments, to: '/docs/practices/humanoid/microduck-rl/experiment-notes', description: t.experimentsDescription, meta: t.metaNotes, tone: 'free', hardware: ['cpu'], topics: ['humanoid', 'rl']},
      ]},
    {id: 'robot-arm', title: t.arm, lead: t.armLead, description: t.armDescription,
      overview: '/docs/practices/robot-arm/placeholder', image: '/img/act-poster.webp', alt: t.actAlt,
      courses: [
        {title: t.act, to: '/docs/practices/vla/act', description: t.actDescription, tags: 'ACT · ALOHA', meta: t.metaMidGpu, tone: 'gpu', hardware: ['gpu'], topics: ['arm', 'vla'], hasCode: true},
        {title: t.mujoco, to: '/docs/practices/robot-arm/mujoco-arm-pick-place', description: t.mujocoDescription, meta: t.metaIntroCpu, tone: 'free', hardware: ['cpu'], topics: ['arm']},
        {title: t.ruaSandbox, to: '/docs/practices/robot-arm/rua-mcp-sandbox', description: t.ruaSandboxDescription, tags: 'MCP · Guardrails · 25 Tests', meta: t.metaBrowser, tone: 'free', hardware: ['browser', 'cpu'], topics: ['arm', 'rua'], interactive: true, hasCode: true},
        {title: t.bimanualSandbox, to: '/docs/practices/robot-arm/bimanual-impedance-sandbox', description: t.bimanualSandboxDescription, tags: '6-DoF · Impedance · 11 Tests', meta: t.metaBrowser, tone: 'free', hardware: ['browser', 'cpu'], topics: ['arm'], interactive: true, hasCode: true},
        {title: t.rekepSandbox, to: '/docs/practices/robot-arm/rekep-constraint-sandbox', description: t.rekepSandboxDescription, tags: 'SE(2) · LM · 13 Tests', meta: t.metaBrowser, tone: 'free', hardware: ['browser', 'cpu'], topics: ['arm', 'rua'], interactive: true, hasCode: true},
        {title: t.safetyEnvelopeSandbox, to: '/docs/practices/robot-arm/safety-envelope-sandbox', description: t.safetyEnvelopeSandboxDescription, tags: 'SSM · PFL · 16 Tests', meta: t.metaBrowser, tone: 'free', hardware: ['browser', 'cpu'], topics: ['arm', 'rua'], interactive: true, hasCode: true},
        {title: t.cbfSafetyFilterSandbox, to: '/docs/practices/robot-arm/cbf-safety-filter-sandbox', description: t.cbfSafetyFilterSandboxDescription, tags: 'CBF-QP · Fail-Closed · 12 Tests', meta: t.metaBrowser, tone: 'free', hardware: ['browser', 'cpu'], topics: ['arm', 'rua'], interactive: true, hasCode: true},
        {title: t.asyncRuaLatencySandbox, to: '/docs/practices/robot-arm/async-rua-latency-sandbox', description: t.asyncRuaLatencySandboxDescription, tags: 'QuickSpotter · γ · 12 Tests', meta: t.metaBrowser, tone: 'free', hardware: ['browser', 'cpu'], topics: ['arm', 'rua'], interactive: true, hasCode: true},
        {title: t.conformalAbstentionSandbox, to: '/docs/practices/robot-arm/conformal-abstention-sandbox', description: t.conformalAbstentionSandboxDescription, tags: 'KnowNo · Split Conformal · 12 Tests', meta: t.metaIntroCpu, tone: 'free', hardware: ['cpu'], topics: ['arm', 'rua'], hasCode: true},
        {title: t.ddpg, to: '/docs/practices/robot-arm/ddpg-mujoco/reacher-v5', meta: t.metaIntroCpu, tone: 'free', hardware: ['cpu'], topics: ['arm', 'rl'], children: [
          {title: 'InvertedPendulum', to: '/docs/practices/robot-arm/ddpg-mujoco/invertedpendulum-v5'},
          {title: 'Reacher', to: '/docs/practices/robot-arm/ddpg-mujoco/reacher-v5'},
          {title: 'Pusher', to: '/docs/practices/robot-arm/ddpg-mujoco/pusher-v5'},
        ]},
        {title: t.recap, to: '/docs/practices/vla/recap', description: t.recapDescription, meta: t.metaAdvGpu, tone: 'gpu', hardware: ['gpu'], topics: ['arm', 'vla', 'rl'], hasCode: true},
        {title: t.ros2Arm, to: '/docs/practices/robot-arm/ros2-arm-control/placeholder', description: t.ros2ArmDescription, meta: t.metaGuide, tone: 'free', hardware: ['cpu', 'real'], topics: ['arm']},
        {title: t.imitationArm, to: '/docs/practices/robot-arm/imitation-learning/placeholder', description: t.imitationArmDescription, meta: t.metaMidGpu, tone: 'gpu', hardware: ['gpu'], topics: ['arm', 'vla']},
        {title: t.lerobot, to: '/docs/practices/robot-arm/data-collection/lerobot-course', description: t.lerobotDescription, meta: t.metaIntroCpu, tone: 'free', hardware: ['cpu'], topics: ['arm', 'vla']},
        {title: t.so101, to: '/docs/practices/robot-arm/data-collection/so101-lerobot-real', description: t.so101Description, meta: t.metaRealArm, tone: 'real', hardware: ['real'], topics: ['arm', 'vla']},
      ]},
    {id: 'amd', title: t.amd, lead: t.amdLead, description: t.amdDescription,
      overview: '/docs/practices/amd/intro', image: '/img/pupper-poster.webp', alt: t.pupperAlt,
      courses: [
        {title: t.go2Mjx, to: '/docs/practices/amd/unitree-rl-mjx', description: t.go2MjxDescription, tags: 'ROCm 10.2 · MJX · 4.5h', meta: t.metaGpuRocm, tone: 'gpu', hardware: ['browser', 'gpu'], topics: ['quadruped', 'rl'], interactive: true, hasCode: true},
        {title: t.cloud, to: '/docs/practices/amd/aup-learning-cloud', description: t.cloudDescription, meta: t.metaCloud, tone: 'free', hardware: ['browser'], topics: []},
        {title: t.pupperAmd, to: '/docs/practices/amd/pupper-control/intro', description: t.pupperAmdDescription, tags: 'AMD · PPO · VLA', meta: t.metaGpuRocm, tone: 'gpu', hardware: ['gpu'], topics: ['quadruped', 'rl', 'vla'], hasCode: true},
        {title: t.microduckAmd, to: '/docs/practices/amd/microduck-rl', description: t.microduckAmdDescription, meta: t.metaGpuRocm, tone: 'gpu', hardware: ['gpu'], topics: ['humanoid', 'rl'], hasCode: true},
        {title: t.actAmd, to: '/docs/practices/amd/vla-act', description: t.actAmdDescription, meta: t.metaGpuRocm, tone: 'gpu', hardware: ['gpu'], topics: ['arm', 'vla'], hasCode: true},
      ]},
  ];
}

export function planningCourses(): Course[] {
  const t = hubText();
  return [
    {title: t.mobile, to: '/docs/practices/mobile-manipulation/placeholder', meta: t.metaGuide, tone: 'free', hardware: ['cpu'], topics: ['mobile-manipulation', 'rua']},
    {title: t.mobileNav, to: '/docs/practices/mobile-manipulation/navigation-basics/placeholder', meta: t.metaGuide, tone: 'free', hardware: ['cpu'], topics: ['mobile-manipulation']},
    {title: t.mpcNavSandbox, to: '/docs/practices/mobile-manipulation/navigation-basics/mpc-sandbox', description: t.mpcNavSandboxDescription, tags: 'MPC · MPPI · CEM · 14 Tests', meta: t.metaBrowser, tone: 'free', hardware: ['browser', 'cpu'], topics: ['mobile-manipulation'], interactive: true, hasCode: true},
    {title: t.mobileVln, to: '/docs/practices/mobile-manipulation/vision-language-nav/placeholder', meta: t.metaGuide, tone: 'free', hardware: ['cpu', 'gpu'], topics: ['mobile-manipulation', 'vla']},
    {title: t.vlnFoundationModels, to: '/docs/practices/mobile-manipulation/vision-language-nav/vln-foundation-models', description: t.vlnFoundationModelsDescription, tags: 'NaVILA · Uni-NaVid · StreamVLN · DualVLN', meta: t.metaGuide, tone: 'free', hardware: ['cpu', 'gpu'], topics: ['mobile-manipulation', 'vla']},
    {title: t.vlnTopoSandbox, to: '/docs/practices/mobile-manipulation/vision-language-nav/topo-sandbox', meta: t.metaBrowser, tone: 'free', hardware: ['browser', 'cpu'], topics: ['mobile-manipulation', 'rua'], interactive: true, hasCode: true},
    {title: t.sensorSyncCalibSandbox, to: '/docs/practices/mobile-manipulation/sensor-sync-calib-sandbox', description: t.sensorSyncCalibSandboxDescription, meta: t.metaIntroCpu, tone: 'free', hardware: ['cpu'], topics: ['mobile-manipulation', 'quadruped', 'arm'], hasCode: true},
    {title: t.mobileDemo, to: '/docs/practices/mobile-manipulation/mobile-manip-demo/placeholder', meta: t.metaGuide, tone: 'free', hardware: ['cpu', 'gpu'], topics: ['mobile-manipulation', 'arm']},
    {title: t.wholeBodyIkSandbox, to: '/docs/practices/mobile-manipulation/mobile-manip-demo/whole-body-ik-sandbox', description: t.wholeBodyIkSandboxDescription, tags: 'Whole-Body IK · DLS · 13 Tests', meta: t.metaBrowser, tone: 'free', hardware: ['browser', 'cpu'], topics: ['mobile-manipulation', 'arm'], interactive: true, hasCode: true},
  ];
}

export function foundationGroups(): FoundationGroup[] {
  const t = hubText();
  return [
    {id: 'decision', title: t.brain, lead: t.brainLead, description: t.brainDescription, project: '/docs/practices/quadruped/quaddle-mujoco/vla-data', courses: [
      {title: t.rl, to: '/docs/foundations/rl-for-robotics/intro', meta: t.metaBrowser, tone: 'free', hardware: ['browser', 'cpu'], topics: ['rl'], interactive: true},
      {title: t.vla, to: '/docs/foundations/vla/vla-intro', description: t.vlaDescription, meta: t.metaBrowser, tone: 'free', hardware: ['browser', 'cpu'], topics: ['vla'], interactive: true, hasCode: true},
      {title: t.world, to: '/docs/foundations/world-model/intro', description: t.worldDescription, meta: t.metaAdvGpu, tone: 'gpu', hardware: ['cpu', 'gpu'], topics: ['world-model', 'rl'], hasCode: true},
      {title: t.rua, to: '/docs/foundations/agentic-robotics/intro', description: t.ruaDescription, meta: t.metaIntroCpu, tone: 'free', hardware: ['cpu'], topics: ['rua']},
    ]},
    {id: 'control', title: t.control, lead: t.controlLead, description: t.controlDescription, project: '/docs/practices/quadruped/cs123/intro', courses: [
      {title: t.controllers, to: '/docs/foundations/controllers/intro', description: t.controllersDescription, meta: t.metaGuide, tone: 'free', hardware: ['cpu'], topics: []},
      {title: t.ppo, to: '/docs/foundations/rl-for-robotics/ppo', meta: t.metaIntroCpu, tone: 'free', hardware: ['cpu'], topics: ['rl']},
      {title: t.planningMotion, to: '/docs/foundations/robotics-and-ros2/moveit2_basics', meta: t.metaIntroCpu, tone: 'free', hardware: ['cpu'], topics: ['arm', 'mobile-manipulation'], hasCode: true},
    ]},
    {id: 'perception', title: t.perception, lead: t.perceptionLead, description: t.perceptionDescription, project: '/docs/practices/robot-arm/data-collection/so101-lerobot-real', courses: [
      {title: t.vlm, to: '/docs/foundations/vlm/intro', meta: t.metaGuide, tone: 'free', hardware: ['cpu'], topics: ['vla']},
      {title: t.perceptionOverview, to: '/docs/foundations/perception/placeholder', meta: t.metaGuide, tone: 'free', hardware: ['cpu'], topics: ['mobile-manipulation', 'arm']},
      {title: t.calibration, to: '/docs/foundations/perception/sensor-calibration-sim2real', meta: t.metaBrowser, tone: 'free', hardware: ['browser', 'cpu', 'real'], topics: ['arm', 'quadruped', 'mobile-manipulation'], interactive: true, hasCode: true},
      {title: t.stateEstimation, to: '/docs/foundations/perception/odo-timestamps-state-estimation', meta: t.metaGuide, tone: 'free', hardware: ['cpu'], topics: ['mobile-manipulation', 'quadruped']},
      {title: t.projection, to: '/docs/foundations/perception/sensor-projection', meta: t.metaGuide, tone: 'free', hardware: ['cpu'], topics: ['mobile-manipulation']},
      {title: t.onlineCalibration, to: '/docs/foundations/perception/online-calibration-diagnosis', meta: t.metaRealGuide, tone: 'real', hardware: ['cpu', 'real'], topics: ['arm', 'quadruped', 'mobile-manipulation']},
      {title: t.tactileSimSkins, to: '/docs/foundations/perception/tactile-simulation-and-skins', description: t.tactileSimSkinsDescription, tags: 'TACTO · Taxim · TacEx · AnySkin', meta: t.metaGuide, tone: 'free', hardware: ['cpu', 'gpu', 'real'], topics: ['arm', 'vla']},
    ]},
    {id: 'engineering', title: t.engineering, lead: t.engineeringLead, description: t.engineeringDescription, project: '/docs/practices/robot-arm/data-collection/lerobot-course', courses: [
      {title: t.simulationTools, to: '/docs/foundations/simulation/intro', description: t.simulationToolsDescription, meta: t.metaBrowser, tone: 'free', hardware: ['browser', 'cpu'], topics: ['rl'], interactive: true},
      {title: 'ROS2', to: '/docs/foundations/robotics-and-ros2/intro', meta: t.metaIntroCpu, tone: 'free', hardware: ['cpu'], topics: ['arm', 'mobile-manipulation'], hasCode: true},
      {title: t.communication, to: '/docs/foundations/communication/can-mcu', meta: t.metaRealGuide, tone: 'real', hardware: ['real'], topics: []},
      {title: t.hardware, to: '/docs/foundations/hardware/placeholder', description: t.hardwareDescription, meta: t.metaRealGuide, tone: 'real', hardware: ['real'], topics: ['arm', 'quadruped', 'humanoid']},
      {title: t.imitation, to: '/docs/foundations/rl-for-robotics/imitation-learning', meta: t.metaGuide, tone: 'free', hardware: ['cpu'], topics: ['vla', 'arm']},
      {title: t.debuggingPlaybook, to: '/docs/overview/embodied-debugging-playbook', description: t.debuggingPlaybookDescription, meta: t.metaGuide, tone: 'free', hardware: ['cpu', 'real'], topics: ['vla', 'rl', 'rua']},
    ]},
  ];
}
