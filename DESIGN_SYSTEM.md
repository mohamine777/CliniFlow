# Interface brief
Aim for a calm, readable clinic desk. A restrained teal on white is the provisional theme. Avoid decorative dashboards that hide the next action. Use a 4 px scale, 12 px radii, 16 px base text, 44 px minimum primary targets. Tokens: canvas #F4F8F8, surface #FFFFFF, text #102D36, muted #425F68, action #006A62, danger #A12631, focus #254BC7. Verify contrast and keyboard focus. System fonts first with Arabic fallback. Keep dark mode optional.

|Screen|Primary content|Primary action|
|---|---|---|
|Directory|Specialty, location, date, fee and soonest slot. Preserve filters in URL.|View available times|
|Booking|Date strip, morning/afternoon groups, clinic address, local time, doctor and total.|Confirm once|
|My visits|Large ticket, check-in instructions, queue update timestamp and cancellation.|Show QR or print|
|Reception|Search, arrivals by doctor, late minutes, booking origin and payment flags.|Scan or register walk-in|
|Doctor|Current consultation, next eligible number, schedule editor and blocked hours.|Call next, then start and complete|
|Admin|Clinic switcher, invitations, suspended staff, rooms, services, daily reconciliation.|Invite account|
|TV|Full-screen number and room, subdued next numbers, reconnect indicator.|One-time enable audio|
|Operator|Pending clinic listings and status history.|Review publication|

At 360 px use one column and sticky confirmation without hiding errors. At 1280 px use list/detail split. For 1080p TV use 112 px current number and 64 px room. Pair color with text and icons. Announce each new call once per sequence. Provide visual fallback and a staff-triggered recall. Respect reduced motion.
Arabic RTL, French and English LTR. Use logical margins, bdi for ticket IDs and 24-hour times. Persist language on sign-in. Keep QR square with quiet zone. Test 80 mm and A4 print without navigation.
|Key|AR|FR|EN|
|---|---|---|---|
|book|احجز موعدًا|Prendre rendez-vous|Book a visit|
|taken|حُجز هذا الموعد للتو. اختر وقتًا آخر.|Ce créneau vient d’être réservé. Choisissez un autre horaire.|This slot was just taken. Choose another time.|
|call|التذكرة {number}، الغرفة {room}|Ticket {number}, salle {room}|Ticket {number}, room {room}|
|offline|انقطع الاتصال. آخر تحديث {time}|Hors ligne. Dernière mise à jour à {time}|Offline. Last updated at {time}|

Provide loading, empty, permission denied, stale data and retry states. On uncertain submission check original request status before retry. Do not show success until persisted.
