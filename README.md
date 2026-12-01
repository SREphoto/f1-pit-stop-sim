# F1 Pit Stop Telemetry Simulator

Interactive 3D Formula 1 pit stop simulation built with React, TypeScript, Vite, Three.js, React Three Fiber, Drei, and Postprocessing.

## Features
- **Real 3D Models**: 2026 F1 chassis (`f1_car.glb`) with hub-centered wheel pivots and 18 rigged 20-bone pit crew operators (`pit_crew.glb`) cloned via `SkeletonUtils.clone`.
- **Custom GLSL & PBR Shaders**: `onBeforeCompile` blackbody brake rotor thermal glow driven by real-time brake temperature (°C), clearcoat bodywork (`clearcoat: 1.0`), Nomex fabric sheen, iridescent helmet visors (`iridescence: 1.0`), and procedural 2K twill carbon & rubbered pit-asphalt maps.
- **120 Hz Fixed-Timestep Simulation**: Mutable `useRef` physics loop (`dt = 1/120`), hydraulic jack lift, FIA `RELEASE_WAIT`, and world-to-screen projected sequential timing targets.
- **6 Playable Crew Roles**: Front Jackman, Rear Jackman, Wheel Gunner (FL), Tire Off/On (FL), Front Wing Adjuster, and Lollipop / Release Controller, optimized for desktop and mobile touchscreens.

## Development
```bash
npm install
npm run dev
```
