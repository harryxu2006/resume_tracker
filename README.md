# Resume Tracker

A lightweight browser app for tracking internship and job applications with JWT-based user login.

## Features

- Register and log in with a signed JWT session
- Store separate applications for each user
- Add, edit, and delete applications
- Track status, priority, deadline, links, contacts, and notes
- Search, filter, and sort the application table
- View quick status counts
- Export applications to CSV
- Persist data in `data/db.json`

## Run

```bash
npm start
```

Then open `http://localhost:3000`.

No package install is required. The server uses Node's built-in modules only.

## Configuration

Set `JWT_SECRET` in production so tokens are not signed with the development default.
