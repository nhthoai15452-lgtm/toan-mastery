// Vercel Serverless Function: /api/draft-remedial
// AI assists the teacher in drafting a 3-branch mindmap + 3-step remedial problem according to the teacher's prompt.
// Teacher has 100% full control to edit everything before saving!

const MODEL_CHAIN = ['gemini-2.5-flash', 'gemini-2.5-flash-lite'];

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return res.status(500).json({ error: 'Chưa cấu hình GEMINI_API_KEY trên Vercel.' });

  try {
    const { teacherPrompt } = req.body || {};
    if (!teacherPrompt) return res.status(400).json({ error: 'Vui lòng nhập yêu cầu soạn chuyên đề.' });

    const prompt = `Bạn là trợ lý sư phạm Toán THPT hỗ trợ giáo viên soạn nháp một chuyên đề lấy lại gốc theo đúng ý giáo viên:
Yêu cầu của giáo viên: "${teacherPrompt}"

Hãy trả về 1 đối tượng JSON THUẦN (không bọc markdown) đúng cấu trúc sau:
{
  "title": "Lấy gốc: Tên chuyên đề ngắn gọn",
  "chapter": "Tên chương Toán THPT",
  "mindmapCenter": "Từ khóa trung tâm (<= 14 ký tự)",
  "mindmapNodes": [
    {"title": "B1. ...", "detail": "Công thức/ý ngắn gọn <= 38 ký tự"},
    {"title": "B2. ...", "detail": "Công thức/ý ngắn gọn <= 38 ký tự"},
    {"title": "B3. ...", "detail": "Công thức/ý ngắn gọn <= 38 ký tự"}
  ],
  "problemTitle": "Đề bài ví dụ lấy gốc rõ ràng (dùng LaTeX $...$)",
  "steps": [
    {"label": "Bước 1: ...", "type": "choice", "prompt": "Câu hỏi bước 1 (LaTeX $...$)", "options": ["$...$", "$...$", "$...$"], "correct": 0, "answer": "", "foundationId": "mod-dao-ham"},
    {"label": "Bước 2: ...", "type": "number", "prompt": "Câu hỏi bước 2 yêu cầu nhập 1 số nguyên/thập phân ngắn (LaTeX $...$)", "options": [], "correct": 0, "answer": "2", "foundationId": "mod-phuong-trinh"},
    {"label": "Bước 3: ...", "type": "number", "prompt": "Câu hỏi bước 3 chốt kết quả (nhập 1 số ngắn, LaTeX $...$)", "options": [], "correct": 0, "answer": "4", "foundationId": "mod-xet-dau"}
  ]
}
Lưu ý: Kiểm tra thật kỹ tính chính xác toán học của đáp án từng bước; foundationId chọn trong ["mod-dao-ham","mod-phuong-trinh","mod-xet-dau","mod-tiem-can"].`;

    let lastErr = null;
    for (const model of MODEL_CHAIN) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const resp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 4096, temperature: 0.2 }
        })
      });
      const data = await resp.json();
      if (resp.ok) {
        const raw = data.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
        const cleaned = raw.replace(/^```json\s*|\s*```$/g, '').trim();
        return res.status(200).json({ draft: JSON.parse(cleaned) });
      }
      lastErr = data.error?.message || `HTTP ${resp.status}`;
      if (![429, 500, 503].includes(resp.status)) break;
    }
    return res.status(502).json({ error: lastErr || 'AI tạm bận, thử lại sau vài giây.' });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Lỗi soạn nháp chuyên đề' });
  }
}
