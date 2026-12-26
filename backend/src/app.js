require('dotenv').config();

const express = require('express');
const { createServer } = require('http');
const cors = require('cors');

const connectDB = require('./config/db.js');
const { connectToSocket } = require('./controllers/socketManager.js');
const userRoutes = require('./routes/user.routes.js');

const app = express();

const httpServer = createServer(app);

// Socket.IO configuration
const io = connectToSocket(httpServer);

// Port configuration
app.set("port", process.env.PORT || 3000);

// Middlewares
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Routes
app.use('/api/users', userRoutes);

app.get('/home', (req, res) => {
    return res.json({
        message: "Welcome to LinguaMeet AI"
    });
});

// Start application
const startServer = async () => {
    await connectDB();

    httpServer.listen(app.get("port"), () => {
        console.log(
            `Server is running on port ${app.get("port")}`
        );
    });
};

startServer();