export type RecruitRole = "dich" | "timing";

export const RECRUIT_ROLES: Record<RecruitRole, { label: string; desc: string; questions: string[] }> = {
  dich: {
    label: "Thợ làm nhân",
    desc: "Dịch phụ đề",
    questions: [
      "Trình độ hoặc chứng chỉ ngôn ngữ của bạn (chưa có cũng không sao)?",
      "Thể loại phim bạn muốn dịch, và thể loại bạn không nhận?",
      "Bạn đã từng dùng Aegisub chưa?",
    ],
  },
  timing: {
    label: "Thợ canh lửa",
    desc: "Căn thời gian phụ đề",
    questions: [
      "Bạn đã từng dùng Aegisub hoặc phần mềm timing nào chưa?",
      "Bạn có khả năng nghe hiểu tiếng Nhật không?",
    ],
  },
};

/** Câu hỏi chọn ngôn ngữ của thợ làm nhân. Database dựa vào đáp án Eng/Jap để gửi đúng bài test. */
export const LANG_QUESTION = "Bạn dịch từ ngôn ngữ (Jap/Eng) nào?";
export const LANGS = { Eng: "Tiếng Anh (Eng)", Jap: "Tiếng Nhật (Jap)" } as const;

export const COMMON_QUESTIONS = [
  "Bạn đã từng làm sub ở đâu chưa? Nếu có, hãy kể ngắn gọn và đính kèm link sản phẩm.",
  "Mỗi tuần bạn dành được khoảng bao nhiêu thời gian, rảnh vào lúc nào?",
  "Vì sao bạn muốn vào tiệm?",
];

export const APPLICATION_STATUS = {
  new: "Mới",
  contacted: "Đã liên hệ",
  accepted: "Đã nhận",
  rejected: "Không nhận",
} as const;

/** Thêm https:// nếu thiếu và chỉ nhận link Facebook; trả về "" nếu không hợp lệ. */
export function cleanFacebook(raw: string) {
  const v = raw.trim().replace(/^(https?:\/\/)?/i, "https://");
  return /^https:\/\/([a-z0-9-]+\.)*(facebook\.com|fb\.com|fb\.me)\/\S+$/i.test(v) ? v : "";
}
