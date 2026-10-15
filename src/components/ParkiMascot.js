import React, { useCallback, useEffect, useRef } from "react";
import { AccessibilityInfo, StyleSheet, View } from "react-native";
import { GLView } from "expo-gl";
import * as THREE from "three";

const LIME = "#C0F01F";
const DARK = "#172018";

function addSphere(parent, material, position, scale, segments = 24) {
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(1, segments, Math.max(12, segments - 4)),
    material
  );
  mesh.position.set(...position);
  mesh.scale.set(...scale);
  parent.add(mesh);
  return mesh;
}

function addSegment(parent, material, start, end, radius) {
  const from = new THREE.Vector3(...start);
  const to = new THREE.Vector3(...end);
  const direction = to.clone().sub(from);
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.82, radius, direction.length(), 16),
    material
  );
  mesh.position.copy(from).add(to).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
  parent.add(mesh);
  return mesh;
}

function createRenderer(gl) {
  const canvas = {
    width: gl.drawingBufferWidth,
    height: gl.drawingBufferHeight,
    clientHeight: gl.drawingBufferHeight,
    style: {},
    addEventListener: () => {},
    removeEventListener: () => {},
  };
  const renderer = new THREE.WebGLRenderer({ canvas, context: gl, alpha: true, antialias: true });
  renderer.setPixelRatio(1);
  return renderer;
}

function createMascot() {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 40);
  camera.position.set(0, 1.15, 6.2);
  camera.lookAt(0, 0.15, 0);

  scene.add(new THREE.HemisphereLight(0xffffff, 0x4b5544, 2.1));
  const keyLight = new THREE.DirectionalLight(0xffffff, 3.2);
  keyLight.position.set(-3, 5, 5);
  scene.add(keyLight);
  const rimLight = new THREE.DirectionalLight(0xc0f01f, 1.5);
  rimLight.position.set(4, 2, -3);
  scene.add(rimLight);

  const paint = new THREE.MeshStandardMaterial({ color: LIME, roughness: 0.3, metalness: 0.05 });
  const paintShade = new THREE.MeshStandardMaterial({ color: "#91B90A", roughness: 0.42 });
  const glass = new THREE.MeshStandardMaterial({ color: "#26352F", roughness: 0.22, metalness: 0.12 });
  const rubber = new THREE.MeshStandardMaterial({ color: "#202622", roughness: 0.72 });
  const white = new THREE.MeshStandardMaterial({ color: "#FFFFFF", roughness: 0.32 });
  const pupilMaterial = new THREE.MeshStandardMaterial({ color: DARK, roughness: 0.26 });
  const pointerMaterial = new THREE.MeshStandardMaterial({ color: "#FFC451", roughness: 0.36, metalness: 0.08 });

  const car = new THREE.Group();
  scene.add(car);

  addSphere(car, paint, [0, -0.13, 0], [1.22, 0.42, 0.72], 32);
  addSphere(car, paint, [0, -0.05, 0.42], [0.95, 0.29, 0.37], 32);
  addSphere(car, paint, [0, 0.24, -0.06], [0.79, 0.49, 0.57], 32);
  addSphere(car, glass, [0, 0.34, 0.43], [0.68, 0.37, 0.13], 32);

  const eyes = [];
  [-1, 1].forEach((side) => {
    const eye = new THREE.Group();
    eye.position.set(side * 0.235, 0.36, 0.55);
    addSphere(eye, white, [0, 0, 0], [0.155, 0.19, 0.075], 24);
    addSphere(eye, pupilMaterial, [side * 0.018, -0.005, 0.064], [0.073, 0.102, 0.035], 20);
    addSphere(eye, white, [side * 0.035, 0.045, 0.091], [0.024, 0.031, 0.012], 12);
    car.add(eye);
    eyes.push(eye);

    const wheel = addSphere(car, rubber, [side * 0.82, -0.39, 0.04], [0.245, 0.27, 0.24], 24);
    addSphere(car, paintShade, [side * 0.82, -0.39, 0.22], [0.115, 0.13, 0.05], 20);
    wheel.renderOrder = 1;
  });

  const headlightMaterial = new THREE.MeshStandardMaterial({
    color: "#FFF6D0",
    emissive: "#8E7B32",
    emissiveIntensity: 0.25,
  });
  [-1, 1].forEach((side) => {
    addSphere(car, headlightMaterial, [side * 0.83, -0.13, 0.68], [0.14, 0.09, 0.055], 18);
    addSphere(car, paintShade, [side * 1.03, 0.14, 0.2], [0.13, 0.09, 0.16], 18);
  });

  const smileCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.3, -0.2, 0.72),
    new THREE.Vector3(-0.17, -0.29, 0.755),
    new THREE.Vector3(0, -0.32, 0.77),
    new THREE.Vector3(0.17, -0.29, 0.755),
    new THREE.Vector3(0.3, -0.2, 0.72),
  ]);
  car.add(new THREE.Mesh(
    new THREE.TubeGeometry(smileCurve, 24, 0.024, 8, false),
    new THREE.MeshStandardMaterial({ color: DARK, roughness: 0.6 })
  ));

  const arm = new THREE.Group();
  arm.position.set(0.94, 0.02, 0.24);
  car.add(arm);
  addSphere(arm, paintShade, [0, 0, 0], [0.14, 0.14, 0.14], 18);
  addSegment(arm, paint, [0, 0, 0], [0.22, 0.27, 0], 0.09);
  addSphere(arm, paintShade, [0.22, 0.27, 0], [0.105, 0.105, 0.1], 16);
  addSegment(arm, paint, [0.22, 0.27, 0], [0.45, 0.52, 0], 0.075);
  addSphere(arm, paint, [0.47, 0.55, 0], [0.1, 0.1, 0.1], 16);
  addSegment(arm, pointerMaterial, [0.51, 0.59, 0], [0.95, 1.03, 0], 0.026);
  const arrowTip = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.17, 16), pointerMaterial);
  arrowTip.position.set(0.98, 1.08, 0);
  arrowTip.rotation.z = -Math.PI / 4;
  arm.add(arrowTip);

  return { scene, camera, car, arm, eyes };
}

export default function ParkiMascot({ style, pointing = "up", accessibilityLabel = "Parki, the PARKITI parking mascot" }) {
  const frameRef = useRef(null);
  const rendererRef = useRef(null);
  const reducedMotionRef = useRef(false);
  const pointingRef = useRef(pointing);

  useEffect(() => {
    pointingRef.current = pointing;
  }, [pointing]);

  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (active) reducedMotionRef.current = enabled;
      })
      .catch(() => {});
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", (enabled) => {
      reducedMotionRef.current = enabled;
    });
    return () => {
      active = false;
      subscription.remove();
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
      rendererRef.current?.dispose();
      rendererRef.current = null;
    };
  }, []);

  const handleContextCreate = useCallback((gl) => {
    const { scene, camera, car, arm, eyes } = createMascot();
    const renderer = createRenderer(gl);
    renderer.setSize(gl.drawingBufferWidth, gl.drawingBufferHeight, false);
    renderer.setClearColor(0x000000, 0);
    rendererRef.current = renderer;
    camera.aspect = gl.drawingBufferWidth / gl.drawingBufferHeight;
    car.scale.x = Math.max(0.76, Math.min(1, camera.aspect * 0.9));
    camera.updateProjectionMatrix();

    const animate = (timestamp) => {
      const seconds = timestamp / 1000;
      if (!reducedMotionRef.current) {
        car.position.y = Math.sin(seconds * 1.7) * 0.045;
        car.rotation.z = Math.sin(seconds * 1.1) * 0.018;
        const direction = pointingRef.current === "down" ? -1.5 : -0.07;
        arm.rotation.z = direction + Math.sin(seconds * 2.1) * 0.07;
        const blinkPhase = seconds % 5.2;
        const blink = Math.max(0, 1 - Math.abs(blinkPhase - 4.9) / 0.12);
        eyes.forEach((eye) => { eye.scale.y = Math.max(0.12, 1 - blink * 0.88); });
      }
      renderer.render(scene, camera);
      gl.endFrameEXP();
      frameRef.current = requestAnimationFrame(animate);
    };
    frameRef.current = requestAnimationFrame(animate);
  }, []);

  return (
    <View accessible accessibilityRole="image" accessibilityLabel={accessibilityLabel} style={[styles.frame, style]}>
      <GLView style={styles.gl} onContextCreate={handleContextCreate} />
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { width: 260, height: 190, backgroundColor: "transparent" },
  gl: { flex: 1, backgroundColor: "transparent" },
});