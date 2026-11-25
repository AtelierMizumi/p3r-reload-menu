// provenance: shader:MM_CH_Camp_OpMk/res0_shader6_e6_Vertex
#ifdef USE_SKINNING
uniform mat4 bindMatrix;
uniform mat4 bindMatrixInverse;
uniform highp sampler2D boneTexture;

mat4 getBoneMatrix(const in float i) {
  int size = textureSize(boneTexture, 0).x;
  int j = int(i) * 4;
  int x = j % size;
  int y = j / size;
  vec4 v1 = texelFetch(boneTexture, ivec2(x, y), 0);
  vec4 v2 = texelFetch(boneTexture, ivec2(x + 1, y), 0);
  vec4 v3 = texelFetch(boneTexture, ivec2(x + 2, y), 0);
  vec4 v4 = texelFetch(boneTexture, ivec2(x + 3, y), 0);
  return mat4(v1, v2, v3, v4);
}
#endif

out vec2 v_Uv;
out vec3 v_WorldPos;
out vec3 v_WorldNormal;
out vec3 v_ActorOrigin;

void main() {
  v_Uv = uv;

  vec3 localPos = position;
  vec3 localNorm = normal;

#ifdef USE_SKINNING
  mat4 boneMatX = getBoneMatrix(skinIndex.x);
  mat4 boneMatY = getBoneMatrix(skinIndex.y);
  mat4 boneMatZ = getBoneMatrix(skinIndex.z);
  mat4 boneMatW = getBoneMatrix(skinIndex.w);

  vec4 skinVertex = bindMatrix * vec4(localPos, 1.0);
  vec4 skinned = (boneMatX * skinVertex) * skinWeight.x
               + (boneMatY * skinVertex) * skinWeight.y
               + (boneMatZ * skinVertex) * skinWeight.z
               + (boneMatW * skinVertex) * skinWeight.w;
  localPos = (bindMatrixInverse * skinned).xyz;

  mat4 skinMatrix = (boneMatX * skinWeight.x)
                  + (boneMatY * skinWeight.y)
                  + (boneMatZ * skinWeight.z)
                  + (boneMatW * skinWeight.w);
  localNorm = mat3(bindMatrixInverse * skinMatrix * bindMatrix) * localNorm;
#endif

  vec4 worldPos = modelMatrix * vec4(localPos, 1.0);
  v_WorldPos = worldPos.xyz;
  v_WorldNormal = normalize(mat3(modelMatrix) * localNorm);
  v_ActorOrigin = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;

  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
