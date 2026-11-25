// provenance: shader:MM_UI_Configuration_Equalizer/res0_shader4_e2_Pixel
uniform sampler2D u_CA_UI_Configuration_Equalizer;
uniform sampler2D u_T_UI_Camp_Config_Equalizer01;

uniform float u_Time;
uniform float u_Alpha;
uniform float u_Color;
uniform float u_ColorCurve;
uniform float u_LowestValue_Quick;
uniform float u_LowestValue_Slow;
uniform float u_Mask_Quick;
uniform float u_Mask_Slow;
uniform float u_Noise;
uniform float u_Param;
uniform float u_Speed;
uniform float u_Stretch_Quick;
uniform float u_Stretch_Slow;

in vec2 v_Uv;
in vec4 v_Color;
layout(location = 0) out vec4 fragColor;

void main() {
  float gradU = ((abs(u_Color - 0.5) > 1e-5) ? (u_Color >= 0.5 ? u_Color : 0.5) : 0.0) + (v_Uv.y * 0.01);
  vec3 grad = texture(u_CA_UI_Configuration_Equalizer, vec2(gradU, u_ColorCurve)).rgb;
  vec3 base = mix(grad, vec3(u_Param), u_Param);

  float speedPick = (abs(0.5 - u_Speed) > 1e-5) ? (u_Speed <= 0.5 ? 0.20000000298023224 : 0.4000000059604645) : 0.3499999940395355;
  float tScroll = fract(u_Time * 0.05000000074505806);
  float n = texture(
    u_T_UI_Camp_Config_Equalizer01,
    vec2((speedPick * u_Time) + tScroll, (u_Time * 0.5 * (speedPick + u_Noise)) + tScroll)
  ).r;

  float stretch = (abs(0.5 - u_Speed) > 1e-5) ? (u_Speed <= 0.5 ? u_Stretch_Slow : u_Stretch_Quick) : 1.0;
  float lowest = (abs(0.5 - u_Speed) > 1e-5) ? (u_Speed <= 0.5 ? u_LowestValue_Slow : u_LowestValue_Quick) : 0.0;
  float maskDiv = (abs(0.5 - u_Speed) > 1e-5) ? (u_Speed <= 0.5 ? u_Mask_Slow : u_Mask_Quick) : 3.0;

  float edge = (stretch * n) + lowest;
  float waveBand = max(2.0 - (abs(fract((v_Uv.y + 1.0) - edge) - 0.5) * 4.0), 0.0);
  float mask = clamp(
    u_Alpha * (((edge / max(maskDiv, 0.0001) < v_Uv.y) ? 0.0 : 1.0) + ((v_Uv.y < edge) ? 0.0 : -1.0) + min(waveBand, 1.0)),
    0.0,
    1.0
  );

  vec3 outRgb = max(base, 0.0) * mask * v_Color.rgb;
  fragColor = vec4(outRgb, mask * v_Color.a);
}
