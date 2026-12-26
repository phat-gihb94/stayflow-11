/** Bỏ dấu và chữ hoa để tìm "nguyen" ra "Nguyễn". */
export const fold = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[đĐ]/g, "d").toLowerCase().trim();
