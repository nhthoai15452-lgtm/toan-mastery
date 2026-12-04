// Vercel Serverless Function: /api/ocr
// Reads process.env.GEMINI_API_KEY securely on the server with automatic multi-model fallback on 503/429!

export const config = {
  api: {
    bodyParser: {
      sizeLimit: '10mb'
    }
  }
};

const MODEL_CHAIN = [
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite'
];

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({
      error: 'Chưa cấu hình GEMINI_API_KEY trong Vercel Environment Variables.'
    });
  }

  try {
    const { imageBase64, mimeType, pageLabel } = req.body || {};
    if (!imageBase64) {
      return res.status(400).json({ error: 'Thiếu dữ liệu ảnh trang đề.' });
    }

    const prompt = `Bạn là chuyên gia OCR đề thi Toán THPT Việt Nam (cấu trúc 3 phần THPTQG).
Hãy đọc ảnh trang đề thi này (${pageLabel || 'Trang đề'}) và trích xuất TOÀN BỘ 100% các câu hỏi có trên trang (KHÔNG bỏ sót câu nào).
Trả về MẢNG JSON THUẦN đúng cấu trúc sau:
[
  {
    "qType": "mcq" | "tf" | "short",
    "skillId": "don-dieu" | "cuc-tri" | "gtln-gtnn" | "tcn" | "tcd" | "oxyz-vecto" | "oxyz-mp" | "thong-ke" | "nguyen-ham" | "xac-suat",
    "prompt": "Nội dung câu hỏi. MỌI công thức toán PHẢI viết chuẩn LaTeX bọc trong $ ... $ (VD: $\\\\frac{2x-1}{x+1}$, $\\\\int_0^1 x^2\\\\,dx$, $\\\\sqrt{x^2+1}$, $\\\\overrightarrow{AB}$).",
    "options": ["$...$", "$...$", "$...$", "$...$"],
    "correct": 0,
    "statements": [{"text": "a) ...", "answer": true}, {"text": "b) ...", "answer": false}, {"text": "c) ...", "answer": true}, {"text": "d) ...", "answer": false}],
    "answer": "2",
    "explain": "Lời giải ngắn gọn (LaTeX $...$)",
    "imageBox": [ymin, xmin, ymax, xmax] hoặc null
  }
]
QUY TẮC BẮT BUỘC:
1. Cấu trúc (Đề bài phía trên → Hình vẽ/Đồ thị ở giữa → Đáp án A/B/C/D hoặc a) b) c) d) phía dưới) LÀ DUY NHẤT 1 CÂU HỎI — TUYỆT ĐỐI KHÔNG tách thành 2 câu! Gộp chung vào 1 phần tử JSON kèm "imageBox" của hình ở giữa.
2. Chỉ dùng "options"+"correct" khi qType="mcq"; chỉ dùng "statements" (4 ý a,b,c,d) khi qType="tf"; chỉ dùng "answer" khi qType="short".
3. Tự giải chính xác đáp án nếu đề chưa tô đáp án.
4. Nếu câu hỏi có hình vẽ/đồ thị/bảng biến thiên, trả về "imageBox": [ymin, xmin, ymax, xmax] (thang 0..1000, nới nhẹ 12 đơn vị mỗi cạnh); không có hình thì để null.
5. Nếu trang này chỉ là trang bìa hoặc bảng đáp án không chứa nội dung câu hỏi thì trả về [].`;

    let lastError = null;
    for (const modelName of MODEL_CHAIN) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const resp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{
            parts: [
              { inline_data: { mime_type: mimeType || 'image/jpeg', data: imageBase64 } },
              { text: prompt }
            ]
          }],
          generationConfig: {
            responseMimeType: 'application/json',
            maxOutputTokens: 8192,
            temperature: 0.1
          }
        })
      });

      const data = await resp.json();
      if (resp.ok) {
        const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text || '[]';
        const cleaned = rawText.replace(/^```json\s*|\s*```$/g, '').trim();
        let questions = [];
        try {
          questions = JSON.parse(cleaned);
        } catch (e) {
          const lb = cleaned.lastIndexOf(']');
          if (lb > 0) questions = JSON.parse(cleaned.slice(0, lb + 1));
        }
        return res.status(200).json({ questions: Array.isArray(questions) ? questions : [], modelUsed: modelName });
      }

      lastError = data.error?.message || `HTTP ${resp.status}`;
      // On high demand (503/429/500/404), automatically try next fallback model
      if (![429, 500, 503, 404].includes(resp.status)) break;
      await new Promise(r => setTimeout(r, 900));
    }

    return res.status(502).json({ error: lastError || 'Máy chủ AI đang quá tải tạm thời, vui lòng thử lại sau vài giây.' });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Lỗi xử lý OCR trên máy chủ' });
  }
}
