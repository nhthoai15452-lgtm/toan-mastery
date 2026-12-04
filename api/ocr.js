// Vercel Serverless Function: /api/ocr
// Reads process.env.GEMINI_API_KEY securely on the server — NO teacher ever needs to enter an API key!

export const config = {
  api: {
    bodyParser: {
      sizeLimit: '10mb'
    }
  }
};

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
    "skillId": "don-dieu" | "cuc-tri" | "gtln-gtnn" | "tcn" | "tcd",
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

    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;

    let lastError = null;
    for (let attempt = 0; attempt < 2; attempt++) {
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
        return res.status(200).json({ questions: Array.isArray(questions) ? questions : [] });
      }
      lastError = data.error?.message || `HTTP ${resp.status}`;
      if (resp.status !== 429 && resp.status < 500) break;
      await new Promise(r => setTimeout(r, 1200));
    }

    return res.status(502).json({ error: lastError || 'Lỗi gọi máy chủ OCR' });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Lỗi xử lý OCR trên máy chủ' });
  }
}
