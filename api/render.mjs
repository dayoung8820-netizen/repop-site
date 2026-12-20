import { jsonResponse, methodNotAllowed, requireApiKey, getErrorResponse } from "../lib/openai.js";

export default {
  async fetch(request) {
    if (request.method !== "POST") return methodNotAllowed();
    try {
      const apiKey = requireApiKey();
      const incoming = await request.formData();
      const image = incoming.get("image");
      const refs = incoming.getAll("reference");
      const prompt = String(incoming.get("prompt") || "").trim();
      if (!image || typeof image.arrayBuffer !== "function") return jsonResponse({ error: "3D 렌더 이미지가 없습니다." }, 400);
      if (refs.length > 2 || refs.some(f => !f || typeof f.arrayBuffer !== "function" || !/^image\/(png|jpeg|webp)$/.test(f.type))) return jsonResponse({ error: "참고 사진 형식 또는 개수를 확인해 주세요." }, 400);
      if (image.size + refs.reduce((n,f)=>n+f.size,0) > 3.8 * 1024 * 1024) return jsonResponse({ error: "렌더 참고 이미지가 너무 큽니다. 사진 수를 줄여 주세요." }, 413);
      if (!/^image\/(png|jpeg|webp)$/.test(image.type)) return jsonResponse({ error: "PNG, JPG, WEBP 이미지가 필요합니다." }, 415);
      if (!prompt) return jsonResponse({ error: "렌더링 설명이 없습니다." }, 400);
      const outgoing = new FormData();
      outgoing.append("model", process.env.OPENAI_IMAGE_MODEL || "gpt-image-2.6-sunburst");
      outgoing.append("prompt", prompt.slice(0, 12000));
      const imageField = refs.length ? "image[]" : "image";
      outgoing.append(imageField, image, image.name || "repop-layout.jpg");
      refs.forEach((f,i)=>outgoing.append(imageField,f,f.name || `reference-${i+1}.jpg`));
      outgoing.append("n", "1");
      outgoing.append("output_format", "png");
      const response = await fetch("https://api.openai.com/v1/images/edits", {
        method: "POST",
        headers: { authorization: `Bearer ${apiKey}` },
        body: outgoing,
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        const error = new Error(payload?.error?.message || `이미지 생성 요청 실패 (${response.status})`);
        error.status = response.status;
        throw error;
      }
      const imageBase64 = payload?.data?.[0]?.b64_json;
      if (!imageBase64) throw new Error("AI가 이미지 결과를 반환하지 않았습니다.");
      if (imageBase64.length > 4.3 * 1024 * 1024) return jsonResponse({ error: "생성된 이미지가 서버 전송 한도를 초과했습니다. 관리자에게 알려 주세요." }, 502);
      return jsonResponse({ image: imageBase64, mimeType: "image/png", revisedPrompt: payload?.data?.[0]?.revised_prompt || null });
    } catch (error) {
      return getErrorResponse(error);
    }
  },
};
