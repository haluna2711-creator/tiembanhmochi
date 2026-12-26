import type { Metadata } from "next";
import { RecruitForm } from "./RecruitForm";

export const metadata: Metadata = {
  title: "Tuyển dụng",
  description: "Tiệm bánh Mochi tuyển thợ làm nhân (dịch) và thợ canh lửa (timing).",
};

export default function RecruitPage() {
  return <RecruitForm />;
}
