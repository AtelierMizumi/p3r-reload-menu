// provenance: shader:MM_TutorialGradation/res0_shader4_e17_Pixel
uniform sampler2D u_CA_Tutorial;

uniform float u_BattleCurve;
uniform float u_BattleRate;
uniform float u_CombineCurve;
uniform float u_CombineRate;
uniform float u_DailyCurve;
uniform float u_DailyRate;
uniform float u_DictionaryCurve;
uniform float u_DictionaryRate;
uniform float u_DungeonCurve;
uniform float u_DungeonRate;
uniform float u_SystemCurve;
uniform float u_SystemRate;
uniform vec4 u_Color;

in vec2 v_Uv;
in vec4 v_Color;
layout(location = 0) out vec4 fragColor;

void main() {
  vec4 c0 = texture(u_CA_Tutorial, vec2(v_Uv.x, u_BattleCurve)) * u_BattleRate;
  vec4 c1 = texture(u_CA_Tutorial, vec2(v_Uv.x, u_CombineCurve)) * u_CombineRate;
  vec4 c2 = texture(u_CA_Tutorial, vec2(v_Uv.x, u_DailyCurve)) * u_DailyRate;
  vec4 c3 = texture(u_CA_Tutorial, vec2(v_Uv.x, u_DictionaryCurve)) * u_DictionaryRate;
  vec4 c4 = texture(u_CA_Tutorial, vec2(v_Uv.x, u_DungeonCurve)) * u_DungeonRate;
  vec4 c5 = texture(u_CA_Tutorial, vec2(v_Uv.x, u_SystemCurve)) * u_SystemRate;

  vec4 sum = c0 + c1 + c2 + c3 + c4 + c5;
  vec3 outRgb = mix(sum.rgb, u_Color.rgb, u_Color.a);
  float outAlpha = clamp(sum.a, 0.0, 1.0) * v_Color.a;

  fragColor = vec4(max(outRgb, 0.0) * v_Color.rgb, outAlpha);
}
