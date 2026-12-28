import { useParams } from "react-router-dom";
import { Loaded } from "@/components/page";
import { useApi } from "@/features/useApi";
import { InvoiceBody } from "@/print/InvoicePaper";
import { PrintPage } from "@/print/kit";
import type { InvoiceDetail } from "@/types";

export default function InvoicePrint() {
  const { id } = useParams();
  const query = useApi<InvoiceDetail>(`/invoices/${id}`);
  return <PrintPage title={`Phiếu báo tiền ${query.data?.number ?? ""}`} foot={query.data?.number} back={`/manage/invoices/${id}`}><Loaded query={query}>{(d) => <InvoiceBody d={d} />}</Loaded></PrintPage>;
}
