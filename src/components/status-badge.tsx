import { Badge } from "@/components/ui/badge";
import { BOOKING_STATUS } from "@/lib/labels";

const VARIANT = { CONFIRMED: "outline", CHECKED_IN: "default", CHECKED_OUT: "secondary", CANCELLED: "destructive", NO_SHOW: "destructive" } as const;

export const StatusBadge = ({ status }: { status: keyof typeof BOOKING_STATUS }) => <Badge variant={VARIANT[status]}>{BOOKING_STATUS[status]}</Badge>;
