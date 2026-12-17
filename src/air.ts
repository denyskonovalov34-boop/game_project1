import * as THREE from 'three';
/** Повітря: імла густіша біля землі й світиться в бік місяця чи сонця. Діє на всі матеріали одразу. */
export const air = {
  dir: new Float32Array([0.4, 0.2, -0.8]),
  col: new Float32Array(3),
  low: new Float32Array([0.02, 0.55]),
};
const C = THREE.ShaderChunk as any;
C.fog_pars_vertex = '#ifdef USE_FOG\nvarying vec3 vFogW;\n#endif';
C.fog_vertex = '#ifdef USE_FOG\nvFogW=mvPosition.xyz*mat3(viewMatrix);\n#endif';
C.fog_pars_fragment =
  '#ifdef USE_FOG\nuniform vec3 fogColor,uAirD,uAirC;uniform vec2 uAirL;uniform float fogDensity;varying vec3 vFogW;\n#endif';
C.fog_fragment = `#ifdef USE_FOG
{float L=length(vFogW);vec3 v=vFogW/max(L,1e-4);float b=uAirL.y,k=v.y*L*b,e=abs(k)>1e-3?(1.-exp(-k))/k:1.;
float od=fogDensity*fogDensity*L*L+uAirL.x*exp(-b*max(cameraPosition.y,0.))*min(e,8.)*L;
float m=max(dot(v,uAirD),0.);gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor+uAirC*(pow(m,5.)*.4+pow(m,32.)),1.-exp(-od));}
#endif`;
for (const k in THREE.ShaderLib) {
  const u = (THREE.ShaderLib as any)[k].uniforms;
  if (u?.fogColor) {
    u.uAirD = { value: air.dir };
    u.uAirC = { value: air.col };
    u.uAirL = { value: air.low };
  }
}
