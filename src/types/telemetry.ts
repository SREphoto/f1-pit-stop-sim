export type CrewRole =
  | 'front_jack'
  | 'rear_jack'
  | 'wheel_gunner'
  | 'tire_swap'
  | 'front_wing'
  | 'lollipop';

export type TireCompound = 'SOFT' | 'MEDIUM' | 'HARD' | 'INTER' | 'WET';

export type PitPhase =
  | 'IDLE'
  | 'APPROACH'
  | 'BRAKING'
  | 'SERVICING'
  | 'RELEASE_WAIT'
  | 'LAUNCH'
  | 'COMPLETE';

export type WheelCorner = 'FL' | 'FR' | 'RL' | 'RR';

export type NutState = 'LOCKED_OLD' | 'LOOSENING' | 'OFF' | 'TIGHTENING' | 'TORQUED';

export type TimingJudgment = 'PENDING' | 'PERFECT' | 'GOOD' | 'EARLY' | 'LATE' | 'MISS';

export type GantryLightState = 'OFF' | 'RED' | 'AMBER' | 'GREEN';

export interface CompoundSpec {
  id: TireCompound;
  label: string;
  code: string;
  color: string;
  stripeColor: string;
  optimalTempC: number;
  blanketTempC: number;
}

export const COMPOUND_SPECS: Record<TireCompound, CompoundSpec> = {
  SOFT: {
    id: 'SOFT',
    label: 'P ZERO SOFT',
    code: 'C5',
    color: '#ef4444',
    stripeColor: '#ff2b2b',
    optimalTempC: 102,
    blanketTempC: 100,
  },
  MEDIUM: {
    id: 'MEDIUM',
    label: 'P ZERO MEDIUM',
    code: 'C3',
    color: '#eab308',
    stripeColor: '#ffd400',
    optimalTempC: 96,
    blanketTempC: 95,
  },
  HARD: {
    id: 'HARD',
    label: 'P ZERO HARD',
    code: 'C1',
    color: '#e2e8f0',
    stripeColor: '#f8fafc',
    optimalTempC: 92,
    blanketTempC: 90,
  },
  INTER: {
    id: 'INTER',
    label: 'CINTURATO INTER',
    code: 'I',
    color: '#22c55e',
    stripeColor: '#16e060',
    optimalTempC: 78,
    blanketTempC: 70,
  },
  WET: {
    id: 'WET',
    label: 'CINTURATO WET',
    code: 'W',
    color: '#3b82f6',
    stripeColor: '#248bff',
    optimalTempC: 68,
    blanketTempC: 65,
  },
};

export interface TimingTargetConfig {
  id: number;
  label: string;
  worldPos: [number, number, number];
  duration: number;
  sweetSpotStart: number;
  sweetSpotEnd: number;
}

export interface RoleConfig {
  id: CrewRole;
  title: string;
  shortName: string;
  description: string;
  cameraPos: [number, number, number];
  cameraTarget: [number, number, number];
  crewStationPos: [number, number, number];
  targets: [TimingTargetConfig, TimingTargetConfig, TimingTargetConfig, TimingTargetConfig];
}

export const ROLE_ORDER: CrewRole[] = [
  'front_jack',
  'rear_jack',
  'wheel_gunner',
  'tire_swap',
  'front_wing',
  'lollipop',
];

export const ROLE_CONFIGS: Record<CrewRole, RoleConfig> = {
  front_jack: {
    id: 'front_jack',
    title: 'Front Jackman',
    shortName: 'FRONT JACK',
    description: 'Catch nose, pump hydraulic lift, drop on wheels, swing clear.',
    cameraPos: [2.15, 1.72, 5.25],
    cameraTarget: [0, 0.42, 2.35],
    crewStationPos: [0, 0, 3.68],
    targets: [
      { id: 0, label: 'ENGAGE CRADLE', worldPos: [0, 0.22, 2.78], duration: 0.95, sweetSpotStart: 0.68, sweetSpotEnd: 0.88 },
      { id: 1, label: 'PUMP LIFT', worldPos: [0, 0.46, 3.08], duration: 0.92, sweetSpotStart: 0.68, sweetSpotEnd: 0.88 },
      { id: 2, label: 'DROP CAR', worldPos: [0, 0.28, 2.86], duration: 1.15, sweetSpotStart: 0.68, sweetSpotEnd: 0.88 },
      { id: 3, label: 'SWING CLEAR', worldPos: [1.15, 0.55, 3.22], duration: 0.88, sweetSpotStart: 0.68, sweetSpotEnd: 0.88 },
    ],
  },
  rear_jack: {
    id: 'rear_jack',
    title: 'Rear Jackman',
    shortName: 'REAR JACK',
    description: 'Slide under crash structure, lift rear axle, hold, quick release.',
    cameraPos: [2.25, 1.72, -5.15],
    cameraTarget: [0, 0.45, -2.05],
    crewStationPos: [0, 0, -3.22],
    targets: [
      { id: 0, label: 'SLIDE UNDER', worldPos: [0, 0.22, -2.38], duration: 0.95, sweetSpotStart: 0.68, sweetSpotEnd: 0.88 },
      { id: 1, label: 'LIFT REAR', worldPos: [0, 0.50, -2.56], duration: 0.92, sweetSpotStart: 0.68, sweetSpotEnd: 0.88 },
      { id: 2, label: 'HOLD STEADY', worldPos: [0, 0.58, -2.30], duration: 1.05, sweetSpotStart: 0.68, sweetSpotEnd: 0.88 },
      { id: 3, label: 'QUICK RELEASE', worldPos: [0, 0.25, -2.68], duration: 0.92, sweetSpotStart: 0.68, sweetSpotEnd: 0.88 },
    ],
  },
  wheel_gunner: {
    id: 'wheel_gunner',
    title: 'Wheel Gunner (FL)',
    shortName: 'GUNNER FL',
    description: 'Seat pneumatic socket, break nut torque, drive new nut, confirm green.',
    cameraPos: [2.55, 1.88, 3.55],
    cameraTarget: [0.68, 0.42, 1.65],
    crewStationPos: [1.52, 0, 1.69],
    targets: [
      { id: 0, label: 'SEAT SOCKET', worldPos: [0.92, 0.38, 1.69], duration: 0.90, sweetSpotStart: 0.68, sweetSpotEnd: 0.88 },
      { id: 1, label: 'LOOSEN NUT', worldPos: [1.26, 0.58, 1.98], duration: 0.88, sweetSpotStart: 0.68, sweetSpotEnd: 0.88 },
      { id: 2, label: 'TORQUE NEW NUT', worldPos: [1.20, 0.54, 1.38], duration: 1.02, sweetSpotStart: 0.68, sweetSpotEnd: 0.88 },
      { id: 3, label: 'CONFIRM GREEN', worldPos: [1.42, 0.86, 1.69], duration: 0.86, sweetSpotStart: 0.68, sweetSpotEnd: 0.88 },
    ],
  },
  tire_swap: {
    id: 'tire_swap',
    title: 'Tire Off / On (FL)',
    shortName: 'TIRE OFF/ON',
    description: 'Grip worn slick, pull clear of hub, align fresh compound, seat tire.',
    cameraPos: [2.95, 1.92, 2.85],
    cameraTarget: [0.75, 0.44, 1.69],
    crewStationPos: [1.55, 0, 1.12],
    targets: [
      { id: 0, label: 'GRIP WORN TIRE', worldPos: [0.92, 0.38, 1.69], duration: 0.92, sweetSpotStart: 0.68, sweetSpotEnd: 0.88 },
      { id: 1, label: 'PULL CLEAR', worldPos: [1.42, 0.48, 2.15], duration: 0.92, sweetSpotStart: 0.68, sweetSpotEnd: 0.88 },
      { id: 2, label: 'ALIGN NEW SLICK', worldPos: [1.30, 0.44, 1.28], duration: 0.95, sweetSpotStart: 0.68, sweetSpotEnd: 0.88 },
      { id: 3, label: 'SEAT ON HUB', worldPos: [0.88, 0.36, 1.69], duration: 0.90, sweetSpotStart: 0.68, sweetSpotEnd: 0.88 },
    ],
  },
  front_wing: {
    id: 'front_wing',
    title: 'Front Wing Adjuster',
    shortName: 'FRONT WING',
    description: 'Engage LH flap adjuster, dial +2 clicks aero balance, set RH flap, lock.',
    cameraPos: [1.85, 1.62, 4.75],
    cameraTarget: [0, 0.34, 2.42],
    crewStationPos: [1.34, 0, 2.52],
    targets: [
      { id: 0, label: 'ENGAGE LH FLAP', worldPos: [0.78, 0.28, 2.45], duration: 0.95, sweetSpotStart: 0.68, sweetSpotEnd: 0.88 },
      { id: 1, label: 'DIAL +2 CLICKS', worldPos: [0.70, 0.35, 2.54], duration: 0.90, sweetSpotStart: 0.68, sweetSpotEnd: 0.88 },
      { id: 2, label: 'ENGAGE RH FLAP', worldPos: [-0.78, 0.28, 2.45], duration: 0.92, sweetSpotStart: 0.68, sweetSpotEnd: 0.88 },
      { id: 3, label: 'LOCK & CLEAR', worldPos: [0, 0.36, 2.65], duration: 0.90, sweetSpotStart: 0.68, sweetSpotEnd: 0.88 },
    ],
  },
  lollipop: {
    id: 'lollipop',
    title: 'Lollipop / Release',
    shortName: 'LOLLIPOP',
    description: 'Hold car on marks, verify 4 gun greens, scan pit lane traffic, launch.',
    cameraPos: [3.85, 2.25, 4.85],
    cameraTarget: [0.20, 0.95, 1.10],
    crewStationPos: [2.05, 0, 3.35],
    targets: [
      { id: 0, label: 'HOLD BRAKES', worldPos: [0, 1.05, 1.55], duration: 0.95, sweetSpotStart: 0.68, sweetSpotEnd: 0.88 },
      { id: 1, label: 'VERIFY 4 GUNS', worldPos: [0, 2.55, 1.25], duration: 1.05, sweetSpotStart: 0.68, sweetSpotEnd: 0.88 },
      { id: 2, label: 'CLEAR TRAFFIC', worldPos: [1.70, 1.35, 3.05], duration: 1.05, sweetSpotStart: 0.68, sweetSpotEnd: 0.88 },
      { id: 3, label: 'GREEN RELEASE', worldPos: [0, 2.65, 2.20], duration: 0.90, sweetSpotStart: 0.68, sweetSpotEnd: 0.88 },
    ],
  },
};

export interface TimingTargetState {
  id: number;
  label: string;
  progress: number; // 0 -> 1
  duration: number;
  sweetSpotStart: number;
  sweetSpotEnd: number;
  completed: boolean;
  judgment: TimingJudgment;
  deltaMs: number;
}

export interface ProjectedTargetOverlay {
  id: number;
  label: string;
  x: number;
  y: number;
  visible: boolean;
  active: boolean;
  completed: boolean;
  progress: number;
  inSweetSpot: boolean;
  judgment: TimingJudgment;
  deltaMs: number;
}

export interface CornerServiceState {
  nutState: NutState;
  nutTorquePct: number; // 0..100
  oldWheelPull: number; // 0..1 lateral outward slide
  newWheelSlide: number; // 0..1 lateral inward slide (1 = seated on hub)
  brakeTempC: number;
  tireTempC: number;
  gunConfirm: boolean;
  wheelRemoved: boolean;
  wheelFitted: boolean;
}

export interface FeedbackFlash {
  text: string;
  judgment: TimingJudgment;
  timestamp: number;
}

export interface PitTelemetryState {
  phase: PitPhase;
  phaseTime: number;
  stopTimerMs: number;
  lastStopTimeMs: number | null;
  bestStopTimeMs: number | null;

  carZ: number;
  carSpeedMs: number;
  carSpeedKmh: number;
  wheelSpinRad: number;
  carPitchRad: number;
  carRollRad: number;

  frontJackPct: number;
  rearJackPct: number;
  frontJackSwing: number; // 0 = centered at nose, 1 = swung aside
  rearJackRetract: number; // 0 = engaged under rear, 1 = pulled back clear
  frontWingFlapDeg: number;

  gantryLightState: GantryLightState;
  lollipopRaised: number; // 0 = down/hold, 1 = raised/go
  pitLaneTrafficClear: boolean;

  corners: Record<WheelCorner, CornerServiceState>;

  activeRole: CrewRole;
  selectedCompound: TireCompound;
  fittedCompound: TireCompound;

  targets: [TimingTargetState, TimingTargetState, TimingTargetState, TimingTargetState];
  activeTargetIndex: number;
  perfectCount: number;
  penaltyMs: number;
  projectedTargets: [
    ProjectedTargetOverlay,
    ProjectedTargetOverlay,
    ProjectedTargetOverlay,
    ProjectedTargetOverlay,
  ];
  lastFeedback: FeedbackFlash | null;

  cameraSyncVersion: number;
  freeCam: boolean;
}

function createInitialCorner(brakeTempC: number, tireTempC: number): CornerServiceState {
  return {
    nutState: 'LOCKED_OLD',
    nutTorquePct: 100,
    oldWheelPull: 0,
    newWheelSlide: 0,
    brakeTempC,
    tireTempC,
    gunConfirm: false,
    wheelRemoved: false,
    wheelFitted: false,
  };
}

export function createTargetsForRole(role: CrewRole): [
  TimingTargetState,
  TimingTargetState,
  TimingTargetState,
  TimingTargetState,
] {
  const cfgs = ROLE_CONFIGS[role].targets;
  return [
    {
      id: cfgs[0].id,
      label: cfgs[0].label,
      progress: 0,
      duration: cfgs[0].duration,
      sweetSpotStart: cfgs[0].sweetSpotStart,
      sweetSpotEnd: cfgs[0].sweetSpotEnd,
      completed: false,
      judgment: 'PENDING',
      deltaMs: 0,
    },
    {
      id: cfgs[1].id,
      label: cfgs[1].label,
      progress: 0,
      duration: cfgs[1].duration,
      sweetSpotStart: cfgs[1].sweetSpotStart,
      sweetSpotEnd: cfgs[1].sweetSpotEnd,
      completed: false,
      judgment: 'PENDING',
      deltaMs: 0,
    },
    {
      id: cfgs[2].id,
      label: cfgs[2].label,
      progress: 0,
      duration: cfgs[2].duration,
      sweetSpotStart: cfgs[2].sweetSpotStart,
      sweetSpotEnd: cfgs[2].sweetSpotEnd,
      completed: false,
      judgment: 'PENDING',
      deltaMs: 0,
    },
    {
      id: cfgs[3].id,
      label: cfgs[3].label,
      progress: 0,
      duration: cfgs[3].duration,
      sweetSpotStart: cfgs[3].sweetSpotStart,
      sweetSpotEnd: cfgs[3].sweetSpotEnd,
      completed: false,
      judgment: 'PENDING',
      deltaMs: 0,
    },
  ];
}

function createInitialOverlay(id: number, label: string): ProjectedTargetOverlay {
  return {
    id,
    label,
    x: -9999,
    y: -9999,
    visible: false,
    active: false,
    completed: false,
    progress: 0,
    inSweetSpot: false,
    judgment: 'PENDING',
    deltaMs: 0,
  };
}

export function createInitialTelemetryState(
  activeRole: CrewRole = 'wheel_gunner',
  selectedCompound: TireCompound = 'SOFT'
): PitTelemetryState {
  const cfgs = ROLE_CONFIGS[activeRole].targets;
  return {
    phase: 'IDLE',
    phaseTime: 0,
    stopTimerMs: 0,
    lastStopTimeMs: null,
    bestStopTimeMs: null,

    carZ: 0,
    carSpeedMs: 0,
    carSpeedKmh: 0,
    wheelSpinRad: 0,
    carPitchRad: 0,
    carRollRad: 0,

    frontJackPct: 0,
    rearJackPct: 0,
    frontJackSwing: 0,
    rearJackRetract: 1,
    frontWingFlapDeg: 0,

    gantryLightState: 'RED',
    lollipopRaised: 0,
    pitLaneTrafficClear: true,

    corners: {
      FL: createInitialCorner(540, 92),
      FR: createInitialCorner(535, 91),
      RL: createInitialCorner(485, 89),
      RR: createInitialCorner(480, 88),
    },

    activeRole,
    selectedCompound,
    fittedCompound: 'HARD',

    targets: createTargetsForRole(activeRole),
    activeTargetIndex: 0,
    perfectCount: 0,
    penaltyMs: 0,
    projectedTargets: [
      createInitialOverlay(0, cfgs[0].label),
      createInitialOverlay(1, cfgs[1].label),
      createInitialOverlay(2, cfgs[2].label),
      createInitialOverlay(3, cfgs[3].label),
    ],
    lastFeedback: null,

    cameraSyncVersion: 0,
    freeCam: false,
  };
}
