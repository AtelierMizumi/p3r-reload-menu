// provenance: shader:MM_UI_Camp_Wave/res0_shader4_e4_Pixel
uniform sampler2D u_T_UI_Field_Day_Wave_Warp_00;
uniform sampler2D u_T_UI_Field_Day_Wave_Warp_01;
uniform sampler2D u_T_UI_Camp_Caustics_00;
uniform sampler2D u_T_UI_Common_Dummy_00_Alp;

uniform vec4 u_Color;
uniform float u_U0;
uniform float u_V0;
uniform float u_U1;
uniform float u_V1;
uniform float u_ScaleWidth;
uniform float u_ScaleHight;
uniform float u_WaveSpeed;
uniform float u_ReflectedLightSpeed;
uniform float u_ProgTime;
uniform float u_Time;

in vec2 v_Uv;
in vec4 v_Color;
layout(location = 0) out vec4 fragColor;

void main() {
  float t = u_Time + u_ProgTime;
  vec2 baseUv = v_Uv;
  vec2 warpUv = baseUv + vec2(t * u_WaveSpeed, t * u_WaveSpeed);

  float warpX = texture(u_T_UI_Field_Day_Wave_Warp_00, warpUv).r;
  float warpY = texture(u_T_UI_Field_Day_Wave_Warp_01, warpUv).r;

  vec2 warpedUv;
  warpedUv.x = (u_ScaleWidth * ((u_U0 * warpX) + baseUv.x)) + u_U1;
  warpedUv.y = ((u_V0 * warpY) + baseUv.y) * u_ScaleHight + u_V1;

  vec2 causticUv = warpedUv + vec2(t * u_ReflectedLightSpeed, t * u_ReflectedLightSpeed);
  vec3 caustics = texture(u_T_UI_Camp_Caustics_00, causticUv).rgb;
  vec3 mixedRgb = mix(caustics, u_Color.rgb, u_Color.a);

  float alphaTex = texture(u_T_UI_Common_Dummy_00_Alp, warpedUv).a;
  float outAlpha = clamp(alphaTex, 0.0, 1.0) * v_Color.a;

  fragColor = vec4(max(mixedRgb, 0.0) * v_Color.rgb, outAlpha);
}
