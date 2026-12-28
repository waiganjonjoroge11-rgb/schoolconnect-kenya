# schoolconnect-kenya

## SchoolConnect Kenya application

This repository is independent from Student Movement Tracker.

### Supabase connection
- Project ref: `zbgefxsshxcaqnemijfq`
- URL: `https://zbgefxsshxcaqnemijfq.supabase.co`
- Frontend uses the publishable API key only. Never commit a service-role key.
- Row Level Security is enabled on all application tables.

### Starter interface
Responsive sign-in and role-aware dashboard shell for `super_admin`, `school_admin`, `teacher`, `parent` and `bursar`. The initial dashboard reads profile, school, students, fee invoices, announcements and direct messages, subject to database permissions.

### Authentication and security
Supabase Auth is used at this stage because `public.profiles.id` references `auth.users`. Do not permit client-side role changes or self-promotion. New users and privileged roles must be provisioned by a trusted server-side process. Firebase Hosting and Firebase Cloud Messaging remain to be connected after a separate Firebase project is configured.

### Run
Serve the repository as a static site, or enable GitHub Pages. Sign-in requires an active row in `public.profiles`.

### Remaining implementation
Secure account provisioning, private student-photo storage, full class/subject/teacher/student management, invoice and payment verification workflows, automatic reminders, messaging, emergency alerts, calendar and Firebase push notifications.
