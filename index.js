const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");
const { MongoClient, ServerApiVersion, ObjectId } = require("mongodb");

// Load env variables
dotenv.config();

const app = express();
const port = process.env.PORT || 5000;

// Middlewares
app.use(cors());
app.use(express.json());

const uri = `mongodb+srv://${process.env.DB_USER}:${process.env.DB_PASSWORD}@cluster0.nwchqiq.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0`;

// Create a MongoClient with a MongoClientOptions object to set the Stable API version
const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  },
});

async function run() {
  try {
    // Connect the client to the server
    await client.connect();
    // Send a ping to confirm a successful connection
    await client.db("admin").command({ ping: 1 });
    console.log("Pinged your deployment. You successfully connected to MongoDB!");
  } catch (err) {
    console.error("MongoDB connection error:", err);
  }
}
run().catch(console.dir);

const db = client.db("TaskHive");
const usersCollection = db.collection("users");
const tasksCollection = db.collection("tasks");

// API Endpoints
// Create a new user
app.post("/users", async (req, res) => {
  const { uid, name, email, role, coins, photoURL } = req.body;

  try {
    const existingUser = await usersCollection.findOne({ uid });
    if (existingUser) return res.status(200).send(existingUser);

    const newUser = {
      uid,
      name,
      email,
      role: role.toLowerCase(),
      coins: parseInt(coins) || 0,
      photoURL,
      createdAt: new Date(),
    };

    const result = await usersCollection.insertOne(newUser);
    res.status(201).send(newUser);
  } catch (error) {
    console.error("Error creating user:", error);
    res.status(500).json({ error: "Failed to create user" });
  }
});

// Get all users
app.get("/users", async (req, res) => {
  try {
    const users = await usersCollection.find({}).toArray();
    res.status(200).json(users);
  } catch (error) {
    console.error("Error fetching users:", error);
    res.status(500).json({ error: "Failed to fetch users" });
  }
});

// Get single user by UID
app.get("/users/:uid", async (req, res) => {
  try {
    const uid = req.params.uid;
    const user = await usersCollection.findOne({ uid });
    if (!user) return res.status(404).json({ error: "User not found" });
    res.status(200).send(user);
  } catch (error) {
    console.error("Error fetching user:", error);
    res.status(500).json({ error: "Failed to fetch user" });
  }
});

// Get user by email
app.get("/users/:email", async (req, res) => {
  try {
    const email = req.params.email;
    const user = await usersCollection.findOne({ email });
    if (!user) return res.status(404).json({ error: "User not found" });
    res.status(200).send(user);
  } catch (error) {
    console.error("Error fetching user by email:", error);
    res.status(500).json({ error: "Failed to fetch user" });
  }
});

// Update user role (deduct coins)
app.patch("/users/deduct-coins/:email", async (req, res) => {
  try {
    const email = req.params.email;
    const { amount } = req.body;
    if (!amount || amount < 0) {
      return res.status(400).json({ error: "Invalid amount" });
    }
    const result = await usersCollection.updateOne(
      { email },
      { $inc: { coins: -parseInt(amount) } }
    );
    if (result.modifiedCount === 0) {
      return res.status(404).json({ error: "User not found or no changes made" });
    }
    res.status(200).json(result);
  } catch (error) {
    console.error("Error deducting coins:", error);
    res.status(500).json({ error: "Failed to deduct coins" });
  }
});

// Add coins to user
app.patch("/users/add-coins/:email", async (req, res) => {
  try {
    const email = req.params.email;
    const { amount } = req.body;
    if (!amount || amount < 0) {
      return res.status(400).json({ error: "Invalid amount" });
    }
    const result = await usersCollection.updateOne(
      { email },
      { $inc: { coins: parseInt(amount) } }
    );
    if (result.modifiedCount === 0) {
      return res.status(404).json({ error: "User not found or no changes made" });
    }
    res.status(200).json(result);
  } catch (error) {
    console.error("Error adding coins:", error);
    res.status(500).json({ error: "Failed to add coins" });
  }
});

// Get top workers
app.get("/top-workers", async (req, res) => {
  try {
    const topWorkers = await usersCollection
      .find({ role: "worker" })
      .sort({ coins: -1 })
      .limit(6)
      .toArray();
    res.status(200).json(topWorkers);
  } catch (error) {
    console.error("Error fetching top workers:", error);
    res.status(500).json({ error: "Failed to fetch top workers" });
  }
});

// Create a new task
app.post("/tasks", async (req, res) => {
  try {
    const task = {
      ...req.body,
      created_at: new Date(req.body.created_at),
      completion_date: new Date(req.body.completion_date),
      is_completed: false, // Default to false for new tasks
    };
    const result = await tasksCollection.insertOne(task);
    res.status(201).json(result);
  } catch (error) {
    console.error("Error creating task:", error);
    res.status(500).json({ error: "Failed to create task" });
  }
});

// Get tasks by buyer email
app.get("/tasks/buyer/:email", async (req, res) => {
  try {
    const email = req.params.email;
    const tasks = await tasksCollection
      .find({ buyer_email: email })
      .sort({ completion_date: -1 }) // Sort by completion_date descending
      .toArray();
    res.status(200).json(tasks);
  } catch (error) {
    console.error("Error fetching tasks:", error);
    res.status(500).json({ error: "Failed to fetch tasks" });
  }
});

// Update a task
app.patch("/tasks/:id", async (req, res) => {
  try {
    const taskId = req.params.id;
    const updates = req.body;

    // Only allow updating specific fields
    const allowedUpdates = {
      task_title: updates.task_title,
      task_detail: updates.task_detail,
      submission_info: updates.submission_info,
    };

    // Remove undefined fields
    Object.keys(allowedUpdates).forEach(
      (key) => allowedUpdates[key] === undefined && delete allowedUpdates[key]
    );

    const result = await tasksCollection.updateOne(
      { _id: new ObjectId(taskId) },
      { $set: allowedUpdates }
    );

    if (result.modifiedCount === 0) {
      return res.status(404).json({ error: "Task not found or no changes made" });
    }
    res.status(200).json(result);
  } catch (error) {
    console.error("Error updating task:", error);
    res.status(500).json({ error: "Failed to update task" });
  }
});

// Delete a task
app.delete("/tasks/:id", async (req, res) => {
  try {
    const taskId = req.params.id;
    const result = await tasksCollection.deleteOne({ _id: new ObjectId(taskId) });

    if (result.deletedCount === 0) {
      return res.status(404).json({ error: "Task not found" });
    }
    res.status(200).json(result);
  } catch (error) {
    console.error("Error deleting task:", error);
    res.status(500).json({ error: "Failed to delete task" });
  }
});

// Test route
app.get("/", (req, res) => {
  res.send("TaskHive server is running");
});

// Start server
app.listen(port, () => {
  console.log(`Server is listening on port ${port}`);
});