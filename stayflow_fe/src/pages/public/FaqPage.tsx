import { useState } from "react";
import { Search } from "@/components/filters";
import { Button } from "@/components/ui/button";
import { matches } from "@/lib/format";
import { Question } from "@/pages/public/LandingPage";
import { Footer, h2, Header, MobileBar, SectionLink, useHead, useLang, useProperty } from "@/pages/public/site";

const MANY = 8;

export default function FaqPage() {
  const { t, lang, name } = useLang();
  const { data: p } = useProperty();
  const [q, setQ] = useState("");
  useHead(p && `${t("Câu hỏi thường gặp", "Questions and answers")} | ${p.name}`, lang);
  const all = p?.faqs ?? [];
  const found = q ? all.filter((f) => matches(q, name(f.question), name(f.answer))) : all;
  return (
    <div className="overflow-x-clip">
      <Header />
      <main className="mx-auto grid max-w-7xl items-start gap-x-16 gap-y-10 px-4 pt-12 pb-24 md:px-8 md:pt-20 md:pb-32 lg:grid-cols-[1fr_1.6fr]">
        <div className="rise lg:sticky lg:top-28">
          <h1 className={h2}>{t("Câu hỏi thường gặp", "Questions and answers")}</h1>
          <p className="mt-5 max-w-md text-lg leading-relaxed text-muted-foreground">{t("Chưa thấy câu của bạn? Gửi câu hỏi kèm ngày dự định đến, chúng tôi trả lời riêng.", "Not here? Send us your question with your dates and we will answer you directly.")}</p>
          <Button size="lg" className="mt-7" asChild><SectionLink to="lien-he">{t("Gửi câu hỏi", "Send a question")}</SectionLink></Button>
        </div>
        <div>
          {all.length > MANY && <div className="mb-5"><Search value={q} onChange={setQ} placeholder={t("Tìm câu hỏi", "Search questions")} /></div>}
          <div style={{ animationDelay: "120ms" }} className="rise border-t">{found.map((f) => <Question key={f.question.vi} q={name(f.question)} a={name(f.answer)} />)}</div>
          {q && !found.length && <p className="py-8 text-muted-foreground">{t("Không có câu nào khớp.", "No questions match.")}</p>}
        </div>
      </main>
      <Footer />
      <MobileBar />
    </div>
  );
}
