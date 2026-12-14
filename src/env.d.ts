declare namespace App {
  interface Locals {
    user: { id: number; username: string } | null;
    /** Jumlah pesanan belum siap, diambil bersama cek sesi di middleware. */
    pending?: number;
  }
}
