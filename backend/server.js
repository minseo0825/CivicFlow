if (process.env.NODE_ENV !== 'production') {
  require('dotenv').config();
}

const express = require('express');
const cors = require('cors');
const app = express();

app.use(cors({ origin: '*' }));

const aiRoutes = require('./routes/aiRoutes');
app.use('/api/ai', express.json({ limit: '15mb' }), aiRoutes);
app.use(express.json());

const authRoutes = require('./routes/authRoutes');
const complaintRoutes = require('./routes/complaintRoutes');
const classifyRoutes = require('./routes/classifyRoutes');
const statusRoutes = require('./routes/statusRoutes');
const answerRoutes = require('./routes/answerRoutes');
const statsRoutes = require('./routes/statsRoutes');
const departmentRoutes = require('./routes/departmentRoutes');
const scheduleRoutes = require('./routes/scheduleRoutes');
const notificationRoutes = require('./routes/notificationRoutes');
const workNotificationRoutes = require('./routes/workNotificationRoutes');
const checklistRoutes = require('./routes/checklistRoutes');
const profileRoutes = require('./routes/profileRoutes');
const workStatusRoutes = require('./routes/workStatusRoutes');
const chatRoutes = require('./routes/chatRoutes');

app.use('/api/auth', authRoutes);
app.use('/api/complaints', complaintRoutes);
app.use('/api/complaints', classifyRoutes);
app.use('/api/complaints', statusRoutes);
app.use('/api/complaints', answerRoutes);
app.use('/api/stats', statsRoutes);
app.use('/api/departments', departmentRoutes);
app.use('/api/schedules', scheduleRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/work-notifications', workNotificationRoutes);
app.use('/api/checklist', checklistRoutes);
app.use('/api/profile', profileRoutes);
app.use('/api/work-status', workStatusRoutes);
app.use('/api/chat', chatRoutes);

app.get('/', (req, res) => {
  res.json({ message: '민원 시스템 서버 실행중!' });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`서버 실행중: ${PORT}번 포트`);
  const { sendDeadlineNotifications } = require('./services/deadlineNotifier');
  setTimeout(() => {
    sendDeadlineNotifications();
    setInterval(sendDeadlineNotifications, 24 * 60 * 60 * 1000);
  }, 60 * 1000);
});
