import { COUNTRY_GROUPS, countryName } from "@/lib/countries";

/** Dựng ở máy chủ: tên nước trên trình duyệt có thể khác, làm trang bị vẽ lại. */
export function CountryOptions() {
  return (
    <>
      <option value="">Chọn quốc tịch</option>
      {COUNTRY_GROUPS.map((g) => (
        <optgroup key={g.label} label={g.label}>
          {g.codes.map((c) => (
            <option key={c} value={c}>
              {countryName(c)}
            </option>
          ))}
        </optgroup>
      ))}
    </>
  );
}
