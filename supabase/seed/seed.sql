begin;
insert into public.settings (id, data, role_perms) values (1, '{"company":"PT Nusantara Contoh","appName":"AbsenKu","tz":"Asia/Makassar","theme":"teduh","wa":{"enabled":true,"sender":"","endpoint":"","events":{"checkIn":true,"checkOut":true,"requestNew":true,"requestDecision":true},"templates":{"checkIn":"Halo {nama}, absen masuk Anda tercatat pukul {jam} di {lokasi} ({jarak}). Status: {status}.\n\n— {perusahaan}","checkOut":"Halo {nama}, absen pulang Anda tercatat pukul {jam} di {lokasi}. Jam kerja hari ini: {durasi}. Terima kasih.\n\n— {perusahaan}","requestNew":"Halo {atasan}, ada pengajuan {jenis} dari {nama} untuk {tanggal}.\nAlasan: {alasan}\n\nMohon ditinjau di aplikasi {aplikasi}.","requestDecision":"Halo {nama}, pengajuan {jenis} Anda untuk {tanggal} {status}.{catatan}\n\n— {perusahaan}"}},"checkoutInRadius":true,"demoMode":false,"selfieRequired":true,"accuracyLimit":100,"leaveQuota":12,"sessionMin":30,"lateFine":25000,"bpjsRate":3,"taxRate":2,"overtimeRate":1.5,"monthHours":173,"monthDays":22,"otMaxH":4,"otMinM":30}'::jsonb, '{"employee":["portal"],"approver":["portal","admin.access","request.approve"],"admin":["portal","admin.access","dashboard.view","employee.manage","org.manage","attendance.manage","location.manage","shift.manage","request.approve","request.manageAll","announcement.manage","report.view","audit.view"],"payroll":["admin.access","payroll.manage"],"superadmin":["admin.access","dashboard.view","employee.manage","org.manage","attendance.manage","location.manage","shift.manage","request.approve","request.manageAll","announcement.manage","report.view","audit.view","payroll.manage","settings.manage"]}'::jsonb)
on conflict (id) do update set data = excluded.data, role_perms = excluded.role_perms;
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, email_change, email_change_token_new, recovery_token)
values ('00000000-0000-0000-0000-000000000000', '42b56099-5d57-47e7-89da-0f4b599cf347', 'authenticated', 'authenticated', 'budi@nusantara.co.id', extensions.crypt('budi1234', extensions.gen_salt('bf', 10)), now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '');
insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
values (gen_random_uuid(), '42b56099-5d57-47e7-89da-0f4b599cf347', '42b56099-5d57-47e7-89da-0f4b599cf347', jsonb_build_object('sub', '42b56099-5d57-47e7-89da-0f4b599cf347', 'email', 'budi@nusantara.co.id', 'email_verified', true), 'email', now(), now(), now());
select public.set_pin('42b56099-5d57-47e7-89da-0f4b599cf347', '111111');
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, email_change, email_change_token_new, recovery_token)
values ('00000000-0000-0000-0000-000000000000', '12c998b9-3931-4c1b-8329-74cb0629ba40', 'authenticated', 'authenticated', 'siti@nusantara.co.id', extensions.crypt('karyawan123', extensions.gen_salt('bf', 10)), now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '');
insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
values (gen_random_uuid(), '12c998b9-3931-4c1b-8329-74cb0629ba40', '12c998b9-3931-4c1b-8329-74cb0629ba40', jsonb_build_object('sub', '12c998b9-3931-4c1b-8329-74cb0629ba40', 'email', 'siti@nusantara.co.id', 'email_verified', true), 'email', now(), now(), now());
select public.set_pin('12c998b9-3931-4c1b-8329-74cb0629ba40', '482915');
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, email_change, email_change_token_new, recovery_token)
values ('00000000-0000-0000-0000-000000000000', '961e1805-43d3-41af-b2b3-a2ce32bc8a22', 'authenticated', 'authenticated', 'andi@nusantara.co.id', extensions.crypt('karyawan123', extensions.gen_salt('bf', 10)), now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '');
insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
values (gen_random_uuid(), '961e1805-43d3-41af-b2b3-a2ce32bc8a22', '961e1805-43d3-41af-b2b3-a2ce32bc8a22', jsonb_build_object('sub', '961e1805-43d3-41af-b2b3-a2ce32bc8a22', 'email', 'andi@nusantara.co.id', 'email_verified', true), 'email', now(), now(), now());
select public.set_pin('961e1805-43d3-41af-b2b3-a2ce32bc8a22', '730264');
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, email_change, email_change_token_new, recovery_token)
values ('00000000-0000-0000-0000-000000000000', '540a6f77-fc93-4f31-a76e-adaff2aac93e', 'authenticated', 'authenticated', 'dewi@nusantara.co.id', extensions.crypt('karyawan123', extensions.gen_salt('bf', 10)), now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '');
insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
values (gen_random_uuid(), '540a6f77-fc93-4f31-a76e-adaff2aac93e', '540a6f77-fc93-4f31-a76e-adaff2aac93e', jsonb_build_object('sub', '540a6f77-fc93-4f31-a76e-adaff2aac93e', 'email', 'dewi@nusantara.co.id', 'email_verified', true), 'email', now(), now(), now());
select public.set_pin('540a6f77-fc93-4f31-a76e-adaff2aac93e', '195837');
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, email_change, email_change_token_new, recovery_token)
values ('00000000-0000-0000-0000-000000000000', '28cc4d7a-6dc4-4a36-85d0-d3479134813e', 'authenticated', 'authenticated', 'rudi@nusantara.co.id', extensions.crypt('rudi1234', extensions.gen_salt('bf', 10)), now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '');
insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
values (gen_random_uuid(), '28cc4d7a-6dc4-4a36-85d0-d3479134813e', '28cc4d7a-6dc4-4a36-85d0-d3479134813e', jsonb_build_object('sub', '28cc4d7a-6dc4-4a36-85d0-d3479134813e', 'email', 'rudi@nusantara.co.id', 'email_verified', true), 'email', now(), now(), now());
select public.set_pin('28cc4d7a-6dc4-4a36-85d0-d3479134813e', '222222');
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, email_change, email_change_token_new, recovery_token)
values ('00000000-0000-0000-0000-000000000000', 'ef92dfde-d304-4981-b967-f172fe5301cf', 'authenticated', 'authenticated', 'nur@nusantara.co.id', extensions.crypt('karyawan123', extensions.gen_salt('bf', 10)), now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '');
insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
values (gen_random_uuid(), 'ef92dfde-d304-4981-b967-f172fe5301cf', 'ef92dfde-d304-4981-b967-f172fe5301cf', jsonb_build_object('sub', 'ef92dfde-d304-4981-b967-f172fe5301cf', 'email', 'nur@nusantara.co.id', 'email_verified', true), 'email', now(), now(), now());
select public.set_pin('ef92dfde-d304-4981-b967-f172fe5301cf', '604713');
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, email_change, email_change_token_new, recovery_token)
values ('00000000-0000-0000-0000-000000000000', 'bc6bf562-0c1f-4845-aad1-0ae609c82b53', 'authenticated', 'authenticated', 'rina@nusantara.co.id', extensions.crypt('admin1234', extensions.gen_salt('bf', 10)), now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '');
insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
values (gen_random_uuid(), 'bc6bf562-0c1f-4845-aad1-0ae609c82b53', 'bc6bf562-0c1f-4845-aad1-0ae609c82b53', jsonb_build_object('sub', 'bc6bf562-0c1f-4845-aad1-0ae609c82b53', 'email', 'rina@nusantara.co.id', 'email_verified', true), 'email', now(), now(), now());
select public.set_pin('bc6bf562-0c1f-4845-aad1-0ae609c82b53', '333333');
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, email_change, email_change_token_new, recovery_token)
values ('00000000-0000-0000-0000-000000000000', '3186a4ef-3441-4b0b-873d-eb15b6e36f52', 'authenticated', 'authenticated', 'super@nusantara.co.id', extensions.crypt('super1234', extensions.gen_salt('bf', 10)), now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '');
insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
values (gen_random_uuid(), '3186a4ef-3441-4b0b-873d-eb15b6e36f52', '3186a4ef-3441-4b0b-873d-eb15b6e36f52', jsonb_build_object('sub', '3186a4ef-3441-4b0b-873d-eb15b6e36f52', 'email', 'super@nusantara.co.id', 'email_verified', true), 'email', now(), now(), now());
select public.set_pin('3186a4ef-3441-4b0b-873d-eb15b6e36f52', '444444');
insert into public.departments ("id","name","active") values
('d1','Operasional',true),
('d2','Keuangan',true),
('d3','Sumber Daya Manusia',true),
('d4','Teknologi Informasi',true);
insert into public.positions ("id","name","active") values
('p1','Staf',true),
('p2','Supervisor',true),
('p3','Manajer',true),
('p4','HR Officer',true);
insert into public.shifts ("id","name","start","end","open","close","tolerance","early_tol","break_tol","break_start","break_end","days","active") values
('s1','Reguler','08:00','17:00','06:00','12:00',15,0,5,'12:00','13:00','{"1","2","3","4","5"}',true),
('s2','Gudang Pagi','07:00','15:00','05:30','11:00',10,0,5,'11:00','11:30','{"1","2","3","4","5","6"}',true),
('s3','Gudang Siang','14:00','22:00','12:30','18:00',10,0,5,'18:00','18:30','{"1","2","3","4","5","6"}',true);
insert into public.locations ("id","name","address","lat","lng","radius","active") values
('l1','Kantor Pusat Makassar','Jl. Jend. Sudirman No. 10, Makassar',-5.147665,119.432732,100,true),
('l2','Gudang Tallo','Kawasan Pergudangan Tallo, Makassar',-5.10898,119.44312,150,true);
insert into public.holidays ("id","date","name") values
('h1','2026-12-24','Cuti Bersama Natal'),
('h2','2026-12-25','Hari Raya Natal'),
('h3','2027-01-01','Tahun Baru Masehi');
insert into public.employees ("id","nik","name","email","phone","address","dept_id","pos_id","supervisor_id","join_date","emp_status","active","shift_id","location_ids","base","allowance","bank") values
('e5','KRY-005','Rudi Hartono','rudi@nusantara.co.id','0812-4614497','Makassar, Sulawesi Selatan','d1','p3',null,'2019-03-11','Tetap',true,'s1','{"l1","l2"}',12000000,2000000,'BRI •••• 9632'),
('e1','KRY-001','Budi Santoso','budi@nusantara.co.id','0812-4618830','Makassar, Sulawesi Selatan','d1','p1',null,'2023-02-01','Tetap',true,'s1','{"l1"}',5500000,750000,'BRI •••• 8986'),
('e2','KRY-002','Siti Rahmawati','siti@nusantara.co.id','0812-4713551','Makassar, Sulawesi Selatan','d2','p1',null,'2022-07-18','Tetap',true,'s1','{"l1"}',6000000,800000,'BRI •••• 7676'),
('e3','KRY-003','Andi Pratama','andi@nusantara.co.id','0812-4609600','Makassar, Sulawesi Selatan','d4','p2',null,'2021-09-06','Tetap',true,'s1','{"l1"}',8500000,1200000,'BRI •••• 5651'),
('e4','KRY-004','Dewi Lestari','dewi@nusantara.co.id','0812-4149610','Makassar, Sulawesi Selatan','d2','p2',null,'2020-11-02','Tetap',true,'s1','{"l1"}',7500000,1000000,'BRI •••• 4977'),
('e6','KRY-006','Nur Aisyah','nur@nusantara.co.id','0812-4843800','Makassar, Sulawesi Selatan','d1','p1',null,'2024-01-15','Kontrak',true,'s2','{"l2"}',5000000,700000,'BRI •••• 1678'),
('e7','KRY-007','Rina Wulandari','rina@nusantara.co.id','0812-4455061','Makassar, Sulawesi Selatan','d3','p4',null,'2020-05-04','Tetap',true,'s1','{"l1"}',9000000,1500000,'BRI •••• 6256');
update public.employees set supervisor_id = 'e5' where id = 'e1';
update public.employees set supervisor_id = 'e5' where id = 'e2';
update public.employees set supervisor_id = 'e5' where id = 'e3';
update public.employees set supervisor_id = 'e5' where id = 'e4';
update public.employees set supervisor_id = 'e5' where id = 'e6';
insert into public.profiles ("id","username","email","roles","employee_id","active") values
('42b56099-5d57-47e7-89da-0f4b599cf347','budi','budi@nusantara.co.id','{"employee"}','e1',true),
('12c998b9-3931-4c1b-8329-74cb0629ba40','siti','siti@nusantara.co.id','{"employee"}','e2',true),
('961e1805-43d3-41af-b2b3-a2ce32bc8a22','andi','andi@nusantara.co.id','{"employee"}','e3',true),
('540a6f77-fc93-4f31-a76e-adaff2aac93e','dewi','dewi@nusantara.co.id','{"employee"}','e4',true),
('28cc4d7a-6dc4-4a36-85d0-d3479134813e','rudi','rudi@nusantara.co.id','{"employee","approver"}','e5',true),
('ef92dfde-d304-4981-b967-f172fe5301cf','nur','nur@nusantara.co.id','{"employee"}','e6',true),
('bc6bf562-0c1f-4845-aad1-0ae609c82b53','admin','rina@nusantara.co.id','{"employee","admin","payroll"}','e7',true),
('3186a4ef-3441-4b0b-873d-eb15b6e36f52','super','super@nusantara.co.id','{"superadmin"}',null,true);
insert into public.requests ("id","employee_id","type","start","end","start_time","end_time","reason","attachment","correction","status","approver_id","created_at","history") values
('r1','e1','Cuti','2026-12-14','2026-12-15','','','Acara keluarga di Parepare',null,null,'Menunggu Persetujuan','e5','2026-12-04T06:01:08.700Z','[{"at":"2026-12-04T06:01:08.700Z","by":"Budi Santoso","action":"Dikirim","note":""}]'::jsonb),
('r2','e2','Sakit','2026-11-27','2026-11-27','','','Demam dan flu','{"name":"surat-dokter.pdf","size":182000,"type":"application/pdf"}'::jsonb,null,'Disetujui','e5','2026-11-29T04:01:08.700Z','[{"at":"2026-11-29T04:01:08.700Z","by":"Siti Rahmawati","action":"Dikirim","note":""},{"at":"2026-11-29T05:01:08.700Z","by":"Rudi Hartono","action":"Disetujui","note":"Semoga lekas sembuh"}]'::jsonb),
('r3','e3','Koreksi Absensi','2026-12-03','2026-12-03','','','Lupa check-out karena rapat sampai malam',null,'{"kind":"Lupa check-out","time":"18:30"}'::jsonb,'Menunggu Persetujuan','e5','2026-12-04T03:01:08.700Z','[{"at":"2026-12-04T03:01:08.700Z","by":"Andi Pratama","action":"Dikirim","note":""}]'::jsonb),
('r4','e6','Lembur','2026-12-02','2026-12-02','18:00','21:00','Stock opname akhir bulan',null,null,'Disetujui','e5','2026-12-01T06:01:08.700Z','[{"at":"2026-12-01T06:01:08.700Z","by":"Nur Aisyah","action":"Dikirim","note":""},{"at":"2026-12-01T10:01:08.700Z","by":"Rudi Hartono","action":"Disetujui","note":""}]'::jsonb),
('r5','e1','Izin','2026-11-23','2026-11-23','','','Mengurus dokumen kependudukan',null,null,'Ditolak','e5','2026-11-22T06:01:08.700Z','[{"at":"2026-11-22T06:01:08.700Z","by":"Budi Santoso","action":"Dikirim","note":""},{"at":"2026-11-22T10:01:08.700Z","by":"Rudi Hartono","action":"Ditolak","note":"Bentrok dengan audit internal, ajukan di hari lain"}]'::jsonb),
('r6','e4','Izin Keluar Kantor','2026-12-05','2026-12-05','13:00','15:00','Setor dokumen pajak ke KPP',null,null,'Menunggu Persetujuan','e5','2026-12-05T04:01:08.700Z','[{"at":"2026-12-05T04:01:08.700Z","by":"Dewi Lestari","action":"Dikirim","note":""}]'::jsonb);
insert into public.payroll ("id","period","status","pay_date","created_at","history") values
('pay1','2026-11','Dibayar','2026-11-28','2026-11-25T06:01:08.700Z','[{"at":"2026-11-25T06:01:08.714Z","by":"Rina Wulandari","action":"Dibuat","note":""},{"at":"2026-11-27T06:01:08.714Z","by":"Super Admin","action":"Disetujui","note":""},{"at":"2026-11-28T06:01:08.714Z","by":"Rina Wulandari","action":"Diterbitkan","note":""},{"at":"2026-11-29T06:01:08.714Z","by":"Rina Wulandari","action":"Dibayar","note":""}]'::jsonb);
insert into public.payroll_records ("id","payroll_id","employee_id","data") values
('pay1:e5','pay1','e5','{"employeeId":"e5","base":12000000,"allowance":2000000,"overtimeHours":0,"overtime":0,"bonus":0,"lateCount":4,"lateDed":100000,"absentDays":0,"absentDed":0,"bpjs":360000,"adjust":0,"adjustNote":"","present":21,"wd":21,"gross":14000000,"tax":280000,"totalDed":740000,"net":13260000}'::jsonb),
('pay1:e1','pay1','e1','{"employeeId":"e1","base":5500000,"allowance":750000,"overtimeHours":0,"overtime":0,"bonus":0,"lateCount":1,"lateDed":25000,"absentDays":0,"absentDed":0,"bpjs":165000,"adjust":0,"adjustNote":"","present":21,"wd":21,"gross":6250000,"tax":125000,"totalDed":315000,"net":5935000}'::jsonb),
('pay1:e2','pay1','e2','{"employeeId":"e2","base":6000000,"allowance":800000,"overtimeHours":0,"overtime":0,"bonus":0,"lateCount":5,"lateDed":125000,"absentDays":0,"absentDed":0,"bpjs":180000,"adjust":0,"adjustNote":"","present":20,"wd":21,"gross":6800000,"tax":136000,"totalDed":441000,"net":6359000}'::jsonb),
('pay1:e3','pay1','e3','{"employeeId":"e3","base":8500000,"allowance":1200000,"overtimeHours":0,"overtime":0,"bonus":0,"lateCount":1,"lateDed":25000,"absentDays":0,"absentDed":0,"bpjs":255000,"adjust":0,"adjustNote":"","present":21,"wd":21,"gross":9700000,"tax":194000,"totalDed":474000,"net":9226000}'::jsonb),
('pay1:e4','pay1','e4','{"employeeId":"e4","base":7500000,"allowance":1000000,"overtimeHours":0,"overtime":0,"bonus":0,"lateCount":2,"lateDed":50000,"absentDays":0,"absentDed":0,"bpjs":225000,"adjust":0,"adjustNote":"","present":21,"wd":21,"gross":8500000,"tax":170000,"totalDed":445000,"net":8055000}'::jsonb),
('pay1:e6','pay1','e6','{"employeeId":"e6","base":5000000,"allowance":700000,"overtimeHours":0,"overtime":0,"bonus":0,"lateCount":2,"lateDed":50000,"absentDays":1,"absentDed":227273,"bpjs":150000,"adjust":0,"adjustNote":"","present":24,"wd":25,"gross":5700000,"tax":114000,"totalDed":541273,"net":5158727}'::jsonb),
('pay1:e7','pay1','e7','{"employeeId":"e7","base":9000000,"allowance":1500000,"overtimeHours":0,"overtime":0,"bonus":0,"lateCount":6,"lateDed":150000,"absentDays":2,"absentDed":818182,"bpjs":270000,"adjust":0,"adjustNote":"","present":19,"wd":21,"gross":10500000,"tax":210000,"totalDed":1448182,"net":9051818}'::jsonb);
insert into public.announcements ("id","title","body","target","created_at","by") values
('an1','Jadwal libur Natal & Tahun Baru','Kantor libur pada 24–25 Desember dan 1 Januari. Absensi tidak diwajibkan pada tanggal tersebut.','all','2026-12-03T06:01:08.714Z','Rina Wulandari'),
('an2','Stock opname gudang','Tim Operasional diminta hadir lebih awal pukul 07.00 pada hari Sabtu terakhir bulan ini.','d1','2026-11-30T06:01:08.714Z','Rudi Hartono');
insert into public.notifications ("id","user_id","text","at","read") values
('n3ht0c1850q','42b56099-5d57-47e7-89da-0f4b599cf347','Slip gaji periode 2026-11 telah diterbitkan.','2026-11-28T06:01:08.714Z',false),
('ns8bb84850q','42b56099-5d57-47e7-89da-0f4b599cf347','Pengumuman baru: Jadwal libur Natal & Tahun Baru','2026-12-03T06:01:08.714Z',false),
('ndskn70850q','28cc4d7a-6dc4-4a36-85d0-d3479134813e','Pengajuan Cuti baru dari Budi Santoso menunggu persetujuan Anda.','2026-12-04T06:01:08.714Z',false);
insert into public.audit ("id","at","actor","action","object","summary","extra") values
('lgb1ev36850q','2026-11-29T06:01:08.714Z','Rina Wulandari','Penerbitan slip gaji','Penggajian 2026-11','7 slip diterbitkan','{}'::jsonb),
('lgxsjx8r850q','2026-11-25T06:01:08.714Z','Super Admin','Ubah pengaturan','Pengaturan sistem','Zona waktu: Asia/Makassar','{}'::jsonb);
insert into public.attendance (id, employee_id, date, shift_id, check_in, check_out, break_start, break_end, break_over, status, late_min, review, corrected, note)
select 'a' || substr(md5(e.id || d::text), 1, 12), e.id, d::date, s.id,
  jsonb_build_object('at', ci, 'lat', round((l.lat + r.j1 * 0.0008)::numeric, 6), 'lng', round((l.lng + r.j2 * 0.0008)::numeric, 6), 'accuracy', r.acc, 'locationId', l.id, 'distance', round(abs(r.j1) * 60), 'valid', true),
  jsonb_build_object('at', co, 'lat', round((l.lat - r.j2 * 0.0008)::numeric, 6), 'lng', round((l.lng + r.j1 * 0.0008)::numeric, 6), 'accuracy', r.acc, 'locationId', l.id, 'distance', round(abs(r.j2) * 60), 'valid', true),
  bs, bs + (r.bused || ' minutes')::interval, greatest(0, r.bused - (public.to_min(s.break_end) - public.to_min(s.break_start))),
  case when r.inoff > s.tolerance then 'Terlambat' else 'Hadir' end, case when r.inoff > s.tolerance then r.inoff else 0 end, false, false, ''
from public.employees e
join public.shifts s on s.id = e.shift_id
join public.locations l on l.id = e.location_ids[1]
cross join generate_series(current_date - 40, current_date - 1, interval '1 day') d
cross join lateral (select
  case when random() < 0.15 then 16 + floor(random() * 35)::int else -25 + floor(random() * 35)::int end as inoff,
  floor(random() * 45)::int as outoff, random() - 0.5 as j1, random() - 0.5 as j2, 8 + floor(random() * 30)::int as acc,
  floor(random() * 8)::int as boff, (public.to_min(s.break_end) - public.to_min(s.break_start)) - 5 + floor(random() * 14)::int as bused,
  random() as skip where d is not null) r
cross join lateral (select
  ((d::date + make_interval(mins => public.to_min(s.start) + r.inoff))::timestamp at time zone public.app_tz()) as ci,
  ((d::date + make_interval(mins => public.to_min(s."end") + r.outoff))::timestamp at time zone public.app_tz()) as co,
  ((d::date + make_interval(mins => public.to_min(s.break_start) + r.boff))::timestamp at time zone public.app_tz()) as bs) t
where extract(dow from d)::int = any(s.days) and r.skip > 0.04
  and not exists (select 1 from public.holidays h where h.date = d::date);
delete from public.attendance a using public.requests r
  where r.status = 'Disetujui' and r.type in ('Izin', 'Sakit', 'Cuti') and a.employee_id = r.employee_id and a.date between r."start" and r."end";
update public.attendance a set check_out = null from public.requests r
  where r.type = 'Koreksi Absensi' and r.status = 'Menunggu Persetujuan' and a.employee_id = r.employee_id and a.date = r."start";
commit;
