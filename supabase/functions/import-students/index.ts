import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type StudentRow = { full_name: string; class_name?: string; username: string; password: string };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return Response.json({ error: "Method not allowed" }, { status: 405, headers: corsHeaders });

  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) {
    return Response.json({ error: "Sesi Guru BK tidak ditemukan." }, { status: 401, headers: corsHeaders });
  }

  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const caller = createClient(url, anonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const admin = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: userData, error: userError } = await caller.auth.getUser();
    if (userError || !userData.user) return Response.json({ error: "Sesi tidak valid." }, { status: 401, headers: corsHeaders });
    const teacherId = userData.user.id;

    const { data: teacher, error: teacherError } = await admin
      .from("profiles").select("id,role,approval_status,account_status")
      .eq("id", teacherId).single();
    if (teacherError || teacher?.role !== "guru" || teacher.approval_status !== "approved" || teacher.account_status === "inactive") {
      return Response.json({ error: "Hanya Guru BK aktif yang sudah disetujui dapat mengimpor siswa." }, { status: 403, headers: corsHeaders });
    }

    const body = await req.json();
    const classId = String(body.class_id ?? "");
    const fileName = String(body.file_name ?? "impor-siswa.xlsx").slice(0, 180);
    const rows = body.rows as StudentRow[];
    if (!Array.isArray(rows) || rows.length < 1 || rows.length > 200) {
      return Response.json({ error: "Impor harus berisi 1 sampai 200 siswa per proses." }, { status: 400, headers: corsHeaders });
    }

    const { data: klass, error: classError } = await admin
      .from("tt_classes").select("id,class_name,teacher_id")
      .eq("id", classId).eq("teacher_id", teacherId).eq("is_active", true).single();
    if (classError || !klass) return Response.json({ error: "Kelas tidak ditemukan atau bukan milik Guru BK ini." }, { status: 403, headers: corsHeaders });

    const seen = new Set<string>();
    const results: Array<{ row: number; username: string; status: "created" | "failed"; message: string }> = [];
    let created = 0;

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i] ?? {} as StudentRow;
      const fullName = String(row.full_name ?? "").trim().slice(0, 120);
      const username = String(row.username ?? "").trim().toLowerCase();
      const password = String(row.password ?? "");
      const rowClass = String(row.class_name ?? klass.class_name).trim();

      if (!fullName || !/^[a-z0-9._-]{3,32}$/.test(username) || password.length < 8 || rowClass.toLowerCase() !== klass.class_name.toLowerCase()) {
        results.push({ row: i + 2, username, status: "failed", message: "Nama, username, kelas, atau password tidak valid." });
        continue;
      }
      if (seen.has(username)) {
        results.push({ row: i + 2, username, status: "failed", message: "Username duplikat dalam file." });
        continue;
      }
      seen.add(username);

      const authEmail = username + "@students.temantumbuh.invalid";
      const { data: createdUser, error: createError } = await admin.auth.admin.createUser({
        email: authEmail,
        password,
        email_confirm: true,
        user_metadata: { full_name: fullName, role: "siswa", imported_by_teacher: teacherId },
      });
      if (createError || !createdUser.user) {
        results.push({ row: i + 2, username, status: "failed", message: /already|registered|exists/i.test(createError?.message ?? "") ? "Username sudah digunakan." : "Akun gagal dibuat. Periksa data dan coba lagi." });
        continue;
      }

      const { error: profileError } = await admin.from("profiles").upsert({
        id: createdUser.user.id,
        full_name: fullName,
        role: "siswa",
        teacher_id: teacherId,
        class_id: classId,
        username,
        must_change_password: true,
      }, { onConflict: "id" });

      if (profileError) {
        await admin.auth.admin.deleteUser(createdUser.user.id);
        results.push({ row: i + 2, username, status: "failed", message: "Profil siswa gagal disimpan; akun dibatalkan agar tidak yatim." });
        continue;
      }

      created++;
      results.push({ row: i + 2, username, status: "created", message: "Akun berhasil dibuat." });
    }

    const failed = results.length - created;
    await admin.from("tt_student_import_batches").insert({
      teacher_id: teacherId, class_id: classId, file_name: fileName,
      total_rows: rows.length, created_count: created, failed_count: failed,
    });

    return Response.json({ total: rows.length, created, failed, results }, { headers: corsHeaders });
  } catch (_error) {
    return Response.json({ error: "Impor gagal diproses. Periksa konfigurasi Edge Function dan coba lagi." }, { status: 500, headers: corsHeaders });
  }
});
