import React, { useMemo, useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import { Box, Eye, RotateCw, ShieldAlert } from "lucide-react";
import { useTheme } from "../../context/ThemeContext";
import { isWebGLAvailable, ThreeErrorBoundary } from "./WebGLFallback";

interface PartInspector3DProps {
  categoryCode: string;
  partName: string;
  matchTier?: string;
  specsSummary: Array<{ spec_key: string; candidate_display: string | null }>;
}

const BearingModel: React.FC<{ wireframe: boolean; sealType: string }> = ({ wireframe, sealType }) => {
  const balls = useMemo(() => {
    const arr: Array<[number, number, number]> = [];
    const count = 8;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      arr.push([Math.cos(a) * 0.62, 0, Math.sin(a) * 0.62]);
    }
    return arr;
  }, []);

  const isRubberSeal = sealType.includes("2RS");
  const isMetalShield = sealType.includes("ZZ");

  return (
    <group rotation={[Math.PI / 4, 0, 0]}>
      <mesh castShadow receiveShadow>
        <cylinderGeometry args={[1.05, 1.05, 0.52, 36, 1, true]} />
        <meshStandardMaterial color="#94a3b8" metalness={0.85} roughness={0.25} side={THREE.DoubleSide} wireframe={wireframe} />
      </mesh>
      <mesh position={[0, 0.25, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.82, 1.05, 36]} />
        <meshStandardMaterial color="#cbd5e1" metalness={0.85} roughness={0.22} side={THREE.DoubleSide} wireframe={wireframe} />
      </mesh>
      <mesh position={[0, -0.25, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.82, 1.05, 36]} />
        <meshStandardMaterial color="#cbd5e1" metalness={0.85} roughness={0.22} side={THREE.DoubleSide} wireframe={wireframe} />
      </mesh>
      <mesh castShadow>
        <cylinderGeometry args={[0.42, 0.42, 0.52, 32, 1, true]} />
        <meshStandardMaterial color="#64748b" metalness={0.85} roughness={0.25} side={THREE.DoubleSide} wireframe={wireframe} />
      </mesh>
      <mesh position={[0, 0.25, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.3, 0.48, 32]} />
        <meshStandardMaterial color="#e2e8f0" metalness={0.85} roughness={0.22} side={THREE.DoubleSide} wireframe={wireframe} />
      </mesh>
      {balls.map((pos, idx) => (
        <mesh key={idx} position={pos} castShadow>
          <sphereGeometry args={[0.16, 18, 18]} />
          <meshStandardMaterial color="#f8fafc" metalness={0.95} roughness={0.1} wireframe={wireframe} />
        </mesh>
      ))}
      {(isRubberSeal || isMetalShield) && (
        <mesh position={[0, 0.21, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.46, 0.84, 32]} />
          <meshStandardMaterial
            color={isRubberSeal ? "#1e293b" : "#94a3b8"}
            metalness={isRubberSeal ? 0.1 : 0.8}
            roughness={isRubberSeal ? 0.7 : 0.3}
            transparent
            opacity={0.78}
            side={THREE.DoubleSide}
            wireframe={wireframe}
          />
        </mesh>
      )}
    </group>
  );
};

const MotorModel: React.FC<{ wireframe: boolean; hasFlange: boolean }> = ({ wireframe, hasFlange }) => (
  <group rotation={[0.18, -0.5, 0]}>
    <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
      <cylinderGeometry args={[0.72, 0.72, 1.55, 24]} />
      <meshStandardMaterial color="#1d4ed8" metalness={0.55} roughness={0.42} wireframe={wireframe} />
    </mesh>
    {[-0.5, -0.25, 0, 0.25, 0.5].map((x, idx) => (
      <mesh key={idx} position={[x, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.79, 0.79, 0.06, 20]} />
        <meshStandardMaterial color="#1e40af" metalness={0.55} roughness={0.4} wireframe={wireframe} />
      </mesh>
    ))}
    <mesh position={[-0.92, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
      <cylinderGeometry args={[0.68, 0.72, 0.32, 20]} />
      <meshStandardMaterial color="#334155" metalness={0.6} roughness={0.45} wireframe={wireframe} />
    </mesh>
    <mesh position={[1.15, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
      <cylinderGeometry args={[0.16, 0.16, 0.8, 20]} />
      <meshStandardMaterial color="#e2e8f0" metalness={0.92} roughness={0.18} wireframe={wireframe} />
    </mesh>
    <mesh position={[0, 0.82, 0]}>
      <boxGeometry args={[0.48, 0.3, 0.48]} />
      <meshStandardMaterial color="#0f172a" metalness={0.4} roughness={0.5} wireframe={wireframe} />
    </mesh>
    <mesh position={[0, -0.76, 0]}>
      <boxGeometry args={[1.2, 0.12, 1.05]} />
      <meshStandardMaterial color="#475569" metalness={0.7} roughness={0.35} wireframe={wireframe} />
    </mesh>
    {hasFlange && (
      <mesh position={[0.78, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.92, 0.92, 0.08, 24]} />
        <meshStandardMaterial color="#64748b" metalness={0.75} roughness={0.3} wireframe={wireframe} />
      </mesh>
    )}
  </group>
);

const PumpModel: React.FC<{ wireframe: boolean }> = ({ wireframe }) => (
  <group rotation={[0.15, -0.4, 0]}>
    {/* Volute Casing */}
    <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
      <cylinderGeometry args={[0.78, 0.78, 0.48, 28]} />
      <meshStandardMaterial color="#0f766e" metalness={0.65} roughness={0.35} wireframe={wireframe} />
    </mesh>
    {/* Discharge Flange Top */}
    <mesh position={[0, 0.9, 0]}>
      <cylinderGeometry args={[0.24, 0.24, 0.55, 20]} />
      <meshStandardMaterial color="#64748b" metalness={0.8} roughness={0.28} wireframe={wireframe} />
    </mesh>
    <mesh position={[0, 1.18, 0]}>
      <cylinderGeometry args={[0.38, 0.38, 0.08, 24]} />
      <meshStandardMaterial color="#94a3b8" metalness={0.85} roughness={0.25} wireframe={wireframe} />
    </mesh>
    {/* Suction Flange Front */}
    <mesh position={[0.52, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
      <cylinderGeometry args={[0.32, 0.32, 0.55, 20]} />
      <meshStandardMaterial color="#94a3b8" metalness={0.82} roughness={0.28} wireframe={wireframe} />
    </mesh>
    {/* Bearing Housing & Drive Shaft */}
    <mesh position={[-0.65, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
      <cylinderGeometry args={[0.34, 0.38, 0.85, 20]} />
      <meshStandardMaterial color="#334155" metalness={0.7} roughness={0.4} wireframe={wireframe} />
    </mesh>
    <mesh position={[-1.25, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
      <cylinderGeometry args={[0.14, 0.14, 0.45, 16]} />
      <meshStandardMaterial color="#e2e8f0" metalness={0.92} roughness={0.15} wireframe={wireframe} />
    </mesh>
    {/* Baseplate */}
    <mesh position={[-0.35, -0.82, 0]}>
      <boxGeometry args={[1.9, 0.12, 1.1]} />
      <meshStandardMaterial color="#1e293b" metalness={0.5} roughness={0.55} wireframe={wireframe} />
    </mesh>
  </group>
);

const ValveModel: React.FC<{ wireframe: boolean }> = ({ wireframe }) => (
  <group rotation={[0.2, 0.4, 0]}>
    <mesh castShadow>
      <boxGeometry args={[1.5, 0.58, 0.62]} />
      <meshStandardMaterial color="#94a3b8" metalness={0.75} roughness={0.3} wireframe={wireframe} />
    </mesh>
    {[-0.45, 0, 0.45].map((x, idx) => (
      <mesh key={idx} position={[x, -0.35, 0]}>
        <cylinderGeometry args={[0.12, 0.12, 0.16, 16]} />
        <meshStandardMaterial color="#f59e0b" metalness={0.85} roughness={0.25} wireframe={wireframe} />
      </mesh>
    ))}
    <mesh position={[0.85, 0.25, 0]}>
      <boxGeometry args={[0.56, 0.68, 0.52]} />
      <meshStandardMaterial color="#0f172a" metalness={0.2} roughness={0.6} wireframe={wireframe} />
    </mesh>
    <mesh position={[0.85, 0.64, 0]}>
      <boxGeometry args={[0.28, 0.14, 0.28]} />
      <meshStandardMaterial color="#3b82f6" emissive="#2563eb" emissiveIntensity={0.45} wireframe={wireframe} />
    </mesh>
  </group>
);

const VfdModel: React.FC<{ wireframe: boolean }> = ({ wireframe }) => (
  <group rotation={[0.15, -0.4, 0]}>
    <mesh castShadow>
      <boxGeometry args={[0.95, 1.65, 0.72]} />
      <meshStandardMaterial color="#1e293b" metalness={0.45} roughness={0.45} wireframe={wireframe} />
    </mesh>
    <mesh position={[0, 0.35, 0.37]}>
      <boxGeometry args={[0.56, 0.42, 0.04]} />
      <meshStandardMaterial color="#0284c7" emissive="#0ea5e9" emissiveIntensity={0.35} wireframe={wireframe} />
    </mesh>
    {[-0.32, -0.16, 0, 0.16, 0.32].map((x, idx) => (
      <mesh key={idx} position={[x, 0, -0.4]}>
        <boxGeometry args={[0.05, 1.5, 0.14]} />
        <meshStandardMaterial color="#64748b" metalness={0.8} roughness={0.25} wireframe={wireframe} />
      </mesh>
    ))}
  </group>
);

const SensorModel: React.FC<{ wireframe: boolean }> = ({ wireframe }) => (
  <group rotation={[0, 0, Math.PI / 3]}>
    <mesh>
      <cylinderGeometry args={[0.22, 0.22, 1.55, 24]} />
      <meshStandardMaterial color="#cbd5e1" metalness={0.88} roughness={0.22} wireframe={wireframe} />
    </mesh>
    {[-0.25, 0.25].map((y, idx) => (
      <mesh key={idx} position={[0, y, 0]}>
        <cylinderGeometry args={[0.34, 0.34, 0.12, 6]} />
        <meshStandardMaterial color="#94a3b8" metalness={0.85} roughness={0.28} wireframe={wireframe} />
      </mesh>
    ))}
    <mesh position={[0, 0.84, 0]}>
      <cylinderGeometry args={[0.21, 0.21, 0.14, 24]} />
      <meshStandardMaterial color="#2563eb" emissive="#3b82f6" emissiveIntensity={0.4} wireframe={wireframe} />
    </mesh>
    <mesh position={[0, -0.9, 0]}>
      <cylinderGeometry args={[0.16, 0.16, 0.28, 16]} />
      <meshStandardMaterial color="#0f172a" roughness={0.6} wireframe={wireframe} />
    </mesh>
  </group>
);

const GenericRingPartModel: React.FC<{ wireframe: boolean; isBelt: boolean }> = ({ wireframe, isBelt }) => (
  <group rotation={[Math.PI / 3, 0.3, 0]}>
    <mesh>
      <torusGeometry args={[0.85, isBelt ? 0.16 : 0.22, 18, 40]} />
      <meshStandardMaterial color={isBelt ? "#1e293b" : "#0f172a"} roughness={0.65} metalness={0.2} wireframe={wireframe} />
    </mesh>
    {!isBelt && (
      <mesh>
        <torusGeometry args={[0.68, 0.05, 12, 36]} />
        <meshStandardMaterial color="#f59e0b" metalness={0.85} roughness={0.25} wireframe={wireframe} />
      </mesh>
    )}
  </group>
);

const RotatingPartStage: React.FC<{
  categoryCode: string;
  partName: string;
  specsSummary: Array<{ spec_key: string; candidate_display: string | null }>;
  autoRotate: boolean;
  wireframe: boolean;
}> = ({ categoryCode, partName, specsSummary, autoRotate, wireframe }) => {
  const groupRef = useRef<THREE.Group | null>(null);

  useFrame((_, delta) => {
    if (autoRotate && groupRef.current) {
      groupRef.current.rotation.y += delta * 0.4;
    }
  });

  const code = (categoryCode || "").toUpperCase();
  const lower = partName.toLowerCase();
  const sealSpec = specsSummary.find((s) => s.spec_key === "seal_type")?.candidate_display || partName;
  const mountSpec = specsSummary.find((s) => s.spec_key === "mounting_type")?.candidate_display || "";

  let content: React.ReactNode;
  if (code === "BEARING" || lower.includes("bearing")) {
    content = <BearingModel wireframe={wireframe} sealType={sealSpec.toUpperCase()} />;
  } else if (lower.includes("pump")) {
    content = <PumpModel wireframe={wireframe} />;
  } else if (code === "ELECTRIC_MOTOR" || lower.includes("motor")) {
    content = <MotorModel wireframe={wireframe} hasFlange={mountSpec.includes("5")} />;
  } else if (code === "PNEUMATIC_VALVE" || lower.includes("valve")) {
    content = <ValveModel wireframe={wireframe} />;
  } else if (code === "VFD_DRIVE" || lower.includes("vfd") || lower.includes("drive")) {
    content = <VfdModel wireframe={wireframe} />;
  } else if (code === "PROXIMITY_SENSOR" || lower.includes("sensor")) {
    content = <SensorModel wireframe={wireframe} />;
  } else {
    content = <GenericRingPartModel wireframe={wireframe} isBelt={code === "BELT_PULLEY" || lower.includes("belt")} />;
  }

  return <group ref={groupRef}>{content}</group>;
};

export const PartInspector3D: React.FC<PartInspector3DProps> = ({
  categoryCode,
  partName,
  matchTier,
  specsSummary,
}) => {
  const { theme } = useTheme();
  const isDark = theme === "dark";
  const [autoRotate, setAutoRotate] = useState(true);
  const [wireframe, setWireframe] = useState(false);
  const webglOk = useMemo(() => isWebGLAvailable(), []);

  const fallbackView = (
    <div className="flex h-52 flex-col items-center justify-center rounded-xl border border-slate-800 bg-navy-950 p-4 text-center">
      <Box className="h-8 w-8 text-electric-400" />
      <div className="mt-2 text-xs font-semibold text-slate-200">{partName}</div>
      <div className="mt-1 text-[11px] text-slate-400">
        3D viewport unavailable (WebGL disabled); inspect structured specifications below.
      </div>
    </div>
  );

  return (
    <div className="rounded-xl border border-slate-800 bg-navy-950/90 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-3.5 py-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
          <Box className="h-3.5 w-3.5 text-electric-400" />
          Illustrative 3D Component Model ({categoryCode || "INDUSTRIAL PART"})
          {matchTier && (
            <span className="rounded border border-slate-700 bg-navy-900 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
              {matchTier.replace(/_/g, " ")}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setAutoRotate((v) => !v)}
            className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-medium transition ${
              autoRotate
                ? "border-electric-500/40 bg-electric-600/20 text-electric-300"
                : "border-slate-700 text-slate-400 hover:text-white"
            }`}
          >
            <RotateCw className="h-2.5 w-2.5" /> Spin
          </button>
          <button
            type="button"
            onClick={() => setWireframe((v) => !v)}
            className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-medium transition ${
              wireframe
                ? "border-cyan-500/40 bg-cyan-500/20 text-cyan-300"
                : "border-slate-700 text-slate-400 hover:text-white"
            }`}
          >
            <Eye className="h-2.5 w-2.5" /> Wireframe
          </button>
        </div>
      </div>

      {webglOk ? (
        <ThreeErrorBoundary fallback={fallbackView}>
          <div
            className={`h-52 w-full bg-gradient-to-b ${
              isDark ? "from-navy-950 to-navy-900" : "from-slate-100 to-slate-200"
            }`}
          >
            <Canvas camera={{ position: [2.4, 1.8, 2.7], fov: 40 }} dpr={[1, 1.5]}>
              <ambientLight intensity={isDark ? 0.65 : 0.95} />
              <directionalLight position={[4, 6, 4]} intensity={1.45} />
              <directionalLight position={[-4, -2, -3]} intensity={0.45} color="#3b82f6" />
              <RotatingPartStage
                categoryCode={categoryCode}
                partName={partName}
                specsSummary={specsSummary}
                autoRotate={autoRotate}
                wireframe={wireframe}
              />
              <gridHelper
                args={[6, 12, isDark ? "#1e293b" : "#94a3b8", isDark ? "#0f172a" : "#cbd5e1"]}
                position={[0, -1.05, 0]}
              />
              <OrbitControls enablePan={false} minDistance={1.8} maxDistance={5.5} />
            </Canvas>
          </div>
        </ThreeErrorBoundary>
      ) : (
        fallbackView
      )}

      <div className="flex items-center gap-1.5 border-t border-slate-800 bg-navy-900/90 px-3 py-1.5 text-[10px] text-amber-200/90">
        <ShieldAlert className="h-3.5 w-3.5 text-amber-400 shrink-0" />
        <span>
          Illustrative model (non-CAD). A 3D visualization does not prove compatibility; compatibility is governed strictly by structured specifications and engineering sign-off.
        </span>
      </div>
    </div>
  );
};
