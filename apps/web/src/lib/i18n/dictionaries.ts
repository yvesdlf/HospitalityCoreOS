// ---------------------------------------------------------------------------
// The words
// ---------------------------------------------------------------------------
// The staff portal first, and only the staff portal, which is a deliberate
// order rather than how far anybody got.
//
// The people who need this app in Bahasa Indonesia are the ones clocking in,
// reading a handover and asking for leave — not the ones reading a food cost
// variance report, who chose to work in a system whose reports are in
// English. Translating the management app first would have produced a
// hundred translated strings nobody reading them needed.
//
// English is the fallback and also the source: an English phrase missing from
// `id` shows in English rather than as a key. The management app is therefore
// not broken by being untranslated — it is untranslated, which is a different
// and honest state. `docs/METRICS.md` and the gap list both say so.
//
// Keys are namespaced by where they appear and read as what they say, so a
// grep for a phrase on a screen finds the entry.
// ---------------------------------------------------------------------------

import type { Dictionary } from "./core";

export const en: Dictionary = {
  "lang.label": "Language",

  "portal.tab.home": "Home",
  "portal.tab.inbox": "Inbox",
  "portal.tab.training": "Training",
  "portal.tab.rota": "My rota",
  "portal.tab.leave": "Leave",
  "portal.tab.report": "Report",
  "portal.tab.checks": "Checks",
  "portal.tab.rooms": "Rooms",
  "portal.reportsTo": "reports to {name}",

  "portal.signOut": "Sign out",
  "portal.loading": "Loading…",

  "portal.clock.in": "Clock in",
  "portal.clock.out": "Clock out",
  "portal.clock.since": "Clocked in since {time}",
  "portal.clock.notIn": "Not clocked in",

  "portal.leave.title": "Leave",
  "portal.leave.daysLeft": "days left",
  "portal.leave.taken": { one: "{count} day taken", other: "{count} days taken" },
  "portal.leave.pending": {
    one: "{count} day awaiting a decision",
    other: "{count} days awaiting a decision",
  },
  "portal.leave.ofAllowance": "of {allowance}",
  "portal.leave.carried": "includes {days} carried from last year",
  "portal.leave.carriedUntil": "includes {days} carried from last year, until {date}",
  "portal.leave.used": "{name}: {count} days used",
  "portal.leave.request": "Ask for leave",

  "portal.shift.next": "Next shift",
  "portal.shift.none": "Nothing rostered",
  "portal.documents.unread": { one: "{count} unread", other: "{count} unread" },
  "portal.documents.toSign": {
    one: "{count} to acknowledge",
    other: "{count} to acknowledge",
  },
  "portal.training.outstanding": {
    one: "{count} course outstanding",
    other: "{count} courses outstanding",
  },
  "portal.requests.open": { one: "{count} open", other: "{count} open" },
  "portal.requests.new": "Raise a request",
  // The rest of the staff portal (PLT-006: the lint rule found these untranslated).
  "portal.greeting.morning": "Good morning",
  "portal.greeting.afternoon": "Good afternoon",
  "portal.greeting.evening": "Good evening",
  "portal.home.today": "It's {date}",
  "portal.home.timeOff": "Request time off",
  "portal.home.otherRequest": "Other request",
  "portal.home.board": "Staff board",
  "portal.clock.youAreIn": "You are clocked in",
  "portal.clock.sinceTime": "since {time}",
  "portal.clock.notInNext": "Not clocked in. Next shift {when}.",
  "portal.clock.notInNone": "Not clocked in. Nothing on your rota yet.",
  "portal.rota.notices": "Rota changes this week",
  "portal.rota.published": "On your rota",
  "portal.rota.withdrawn": "No longer yours",
  "portal.rota.certificate": "Certificate to renew",
  "portal.kiosk.title": "Kiosk PIN",
  "portal.kiosk.help": "For clocking in on the tablet at the staff entrance. HR gives you your PIN once your onboarding is done; ask them if you have forgotten it.",
  "portal.home.tasksTab": "Tasks ({count})",
  "portal.home.announcementsTab": "Announcements ({count})",
  "portal.home.noAnnouncements": "Nothing has been sent to you yet.",
  "portal.home.noTasks": "Nothing needs you right now.",
  "portal.home.waiting": "{count} waiting",
  "portal.home.postsPending": { one: "Your board post is waiting for your manager to approve it before anybody else can see it.", other: "{count} of your board posts are waiting for your manager to approve them before anybody else can see them." },
  "portal.leave.seeAll": "See all leave",
  "portal.home.offToday": "Who's off today",
  "portal.home.everybodyIn": "Everybody is in.",
  "portal.home.comingUp": "Coming up",
  "portal.home.nothingComing": "Nothing in the next six weeks.",
  "portal.when.today": "today",
  "portal.when.tomorrow": "tomorrow",
  "portal.when.inDays": { one: "in {count} day", other: "in {count} days" },
  "portal.inbox.emptyTitle": "Nothing has been sent to you",
  "portal.inbox.emptyBody": "Policies, notices and payslips from HR arrive here. Anything needing you to confirm you have read it will say so — and only you can confirm it.",
  "portal.inbox.needsAck": "needs acknowledgement",
  "portal.training.emptyTitle": "No training assigned",
  "portal.training.emptyBody": "Courses and exams appear here when somebody assigns them. Anything that grants a certificate is what lets you be rostered to the roles that need one.",
  "portal.training.completed": "Completed {date}",
  "portal.training.completedScore": "Completed {date} — {score}%",
  "portal.training.due": "Due {date}",
  "portal.training.noDue": "No due date",
  "portal.training.passed": "passed",
  "portal.training.notPassed": "not passed",
  "portal.training.sit": "Sit the exam",
  "portal.training.noExam": "no exam",
  "portal.rota.openShifts": "Open shifts you can take",
  "portal.rota.take": "Take this shift",
  "portal.rota.emptyTitle": "No rota published for you",
  "portal.rota.emptyBody": "Your shifts appear here once the rota is published. A draft is not a promise, so nothing is shown until it is committed.",
  "portal.rota.break": "{minutes} min break",
  "portal.leave.apply": "Apply for leave",
  "portal.leave.emptyTitle": "No leave requested",
  "portal.leave.emptyBody": "Requests you make appear here with their decision. Somebody other than you decides them, whatever their role.",
  "portal.leave.days": { one: "{count} day", other: "{count} days" },
  "portal.leave.attachments": { one: "{count} attachment", other: "{count} attachments" },
  "portal.doc.from": "from {email}",
  "portal.doc.open": "Open {name}",
  "portal.doc.theAttachment": "the attachment",
  "portal.close": "Close",
  "portal.cancel": "Cancel",
  "portal.doc.ack": "I have read and understood this",
  "portal.exam.recorded": "Your result has been recorded and sent to HR and your manager.",
  "portal.exam.intro": { one: "{count} question. The pass mark is 80%.", other: "{count} questions. The pass mark is 80%." },
  "portal.exam.correct": "{correct} of {total} correct",
  "portal.exam.again": "Speak to your manager about sitting it again.",
  "portal.exam.left": "{count} left",
  "portal.exam.submit": "Submit",
  "portal.leave.dialogBody": "This goes to your manager. You will see the decision here.",
  "portal.leave.type": "Type",
  "portal.leave.typeLabel": "Leave type",
  "portal.leave.choose": "Choose",
  "portal.leave.from": "From",
  "portal.leave.to": "To",
  "portal.leave.daysTotal": { one: "{count} day.", other: "{count} days." },
  "portal.leave.sickNote": "Doctor's note",
  "portal.leave.sickNoteHint": "A photograph is fine. Only you and HR can see it — not your colleagues.",
  "portal.leave.note": "Note",
  "portal.leave.submit": "Apply",
};

/*
 * Indonesian.
 *
 * `sif` rather than `shift` because that is what a Balinese kitchen says, and
 * `cuti` for leave because it is the word on the form the government expects.
 * Where the two languages name a thing differently, the Indonesian name wins
 * here — translating the English word back into Indonesian produces a phrase
 * nobody uses.
 *
 * No plural forms: Indonesian does not inflect for number, so each count
 * carries one wording. `core.ts` knows that and never asks for `one`.
 */
export const id: Dictionary = {
  "lang.label": "Bahasa",

  "portal.tab.home": "Beranda",
  "portal.tab.inbox": "Kotak masuk",
  "portal.tab.training": "Pelatihan",
  "portal.tab.rota": "Jadwal saya",
  "portal.tab.leave": "Cuti",
  "portal.tab.report": "Lapor",
  "portal.tab.checks": "Pemeriksaan",
  "portal.tab.rooms": "Kamar",
  "portal.reportsTo": "melapor kepada {name}",

  "portal.signOut": "Keluar",
  "portal.loading": "Memuat…",

  "portal.clock.in": "Absen masuk",
  "portal.clock.out": "Absen keluar",
  "portal.clock.since": "Absen masuk sejak {time}",
  "portal.clock.notIn": "Belum absen masuk",

  "portal.leave.title": "Cuti",
  "portal.leave.daysLeft": "hari tersisa",
  "portal.leave.taken": { other: "{count} hari diambil" } as never,
  "portal.leave.pending": { other: "{count} hari menunggu keputusan" } as never,
  "portal.leave.ofAllowance": "dari {allowance}",
  "portal.leave.carried": "termasuk {days} sisa tahun lalu",
  "portal.leave.carriedUntil": "termasuk {days} sisa tahun lalu, sampai {date}",
  "portal.leave.used": "{name}: {count} hari terpakai",
  "portal.leave.request": "Ajukan cuti",

  "portal.shift.next": "Sif berikutnya",
  "portal.shift.none": "Tidak ada jadwal",
  "portal.documents.unread": { other: "{count} belum dibaca" } as never,
  "portal.documents.toSign": { other: "{count} perlu konfirmasi" } as never,
  "portal.training.outstanding": { other: "{count} pelatihan belum selesai" } as never,
  "portal.requests.open": { other: "{count} terbuka" } as never,
  "portal.requests.new": "Buat permintaan",
  // The rest of the staff portal (PLT-006).
  "portal.greeting.morning": "Selamat pagi",
  "portal.greeting.afternoon": "Selamat siang",
  "portal.greeting.evening": "Selamat malam",
  "portal.home.today": "Hari ini {date}",
  "portal.home.timeOff": "Ajukan cuti",
  "portal.home.otherRequest": "Permintaan lain",
  "portal.home.board": "Papan staf",
  "portal.clock.youAreIn": "Anda sudah absen masuk",
  "portal.clock.sinceTime": "sejak {time}",
  "portal.clock.notInNext": "Belum absen masuk. Sif berikutnya {when}.",
  "portal.clock.notInNone": "Belum absen masuk. Belum ada jadwal untuk Anda.",
  "portal.rota.notices": "Perubahan jadwal minggu ini",
  "portal.rota.published": "Masuk jadwal Anda",
  "portal.rota.withdrawn": "Bukan sif Anda lagi",
  "portal.rota.certificate": "Sertifikat perlu diperpanjang",
  "portal.kiosk.title": "PIN kios",
  "portal.kiosk.help": "Untuk absen di tablet pintu masuk staf. HR memberikan PIN Anda setelah orientasi selesai; tanyakan kepada mereka jika Anda lupa.",
  "portal.home.tasksTab": "Tugas ({count})",
  "portal.home.announcementsTab": "Pengumuman ({count})",
  "portal.home.noAnnouncements": "Belum ada yang dikirim kepada Anda.",
  "portal.home.noTasks": "Tidak ada yang perlu Anda kerjakan saat ini.",
  "portal.home.waiting": "{count} menunggu",
  "portal.home.postsPending": { other: "{count} postingan papan Anda menunggu persetujuan atasan sebelum bisa dilihat orang lain." } as never,
  "portal.leave.seeAll": "Lihat semua cuti",
  "portal.home.offToday": "Siapa yang libur hari ini",
  "portal.home.everybodyIn": "Semua masuk.",
  "portal.home.comingUp": "Akan datang",
  "portal.home.nothingComing": "Tidak ada dalam enam minggu ke depan.",
  "portal.when.today": "hari ini",
  "portal.when.tomorrow": "besok",
  "portal.when.inDays": { other: "{count} hari lagi" } as never,
  "portal.inbox.emptyTitle": "Belum ada yang dikirim kepada Anda",
  "portal.inbox.emptyBody": "Kebijakan, pengumuman, dan slip gaji dari HR masuk ke sini. Yang perlu Anda konfirmasi sudah dibaca akan ditandai, dan hanya Anda yang bisa mengonfirmasinya.",
  "portal.inbox.needsAck": "perlu konfirmasi",
  "portal.training.emptyTitle": "Belum ada pelatihan",
  "portal.training.emptyBody": "Kursus dan ujian muncul di sini saat ditugaskan kepada Anda. Pelatihan yang memberi sertifikat membuat Anda bisa dijadwalkan pada posisi yang membutuhkannya.",
  "portal.training.completed": "Selesai {date}",
  "portal.training.completedScore": "Selesai {date} — {score}%",
  "portal.training.due": "Batas {date}",
  "portal.training.noDue": "Tanpa batas waktu",
  "portal.training.passed": "lulus",
  "portal.training.notPassed": "tidak lulus",
  "portal.training.sit": "Ikuti ujian",
  "portal.training.noExam": "tanpa ujian",
  "portal.rota.openShifts": "Sif kosong yang bisa Anda ambil",
  "portal.rota.take": "Ambil sif ini",
  "portal.rota.emptyTitle": "Belum ada jadwal untuk Anda",
  "portal.rota.emptyBody": "Sif Anda muncul di sini setelah jadwal diterbitkan. Draf belum pasti, jadi belum ditampilkan.",
  "portal.rota.break": "istirahat {minutes} menit",
  "portal.leave.apply": "Ajukan cuti",
  "portal.leave.emptyTitle": "Belum ada pengajuan cuti",
  "portal.leave.emptyBody": "Pengajuan Anda muncul di sini beserta keputusannya. Yang memutuskan selalu orang lain, apa pun jabatannya.",
  "portal.leave.days": { other: "{count} hari" } as never,
  "portal.leave.attachments": { other: "{count} lampiran" } as never,
  "portal.doc.from": "dari {email}",
  "portal.doc.open": "Buka {name}",
  "portal.doc.theAttachment": "lampiran",
  "portal.close": "Tutup",
  "portal.cancel": "Batal",
  "portal.doc.ack": "Saya sudah membaca dan memahami ini",
  "portal.exam.recorded": "Hasil Anda sudah dicatat dan dikirim ke HR dan atasan Anda.",
  "portal.exam.intro": { other: "{count} soal. Nilai lulus 80%." } as never,
  "portal.exam.correct": "{correct} dari {total} benar",
  "portal.exam.again": "Bicarakan dengan atasan Anda untuk mengulang ujian.",
  "portal.exam.left": "{count} lagi",
  "portal.exam.submit": "Kirim",
  "portal.leave.dialogBody": "Pengajuan ini dikirim ke atasan Anda. Keputusannya akan muncul di sini.",
  "portal.leave.type": "Jenis",
  "portal.leave.typeLabel": "Jenis cuti",
  "portal.leave.choose": "Pilih",
  "portal.leave.from": "Dari",
  "portal.leave.to": "Sampai",
  "portal.leave.daysTotal": { other: "{count} hari." } as never,
  "portal.leave.sickNote": "Surat dokter",
  "portal.leave.sickNoteHint": "Foto saja cukup. Hanya Anda dan HR yang bisa melihatnya, rekan kerja tidak.",
  "portal.leave.note": "Catatan",
  "portal.leave.submit": "Ajukan",
};

export const dictionaries = { en, id };
