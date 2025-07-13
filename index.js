const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");
const { MongoClient, ServerApiVersion } = require('mongodb');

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
  }
});

async function run() {
  try {
    // Connect the client to the server	(optional starting in v4.7)
    await client.connect();
    // Send a ping to confirm a successful connection
    await client.db("admin").command({ ping: 1 });
    console.log("Pinged your deployment. You successfully connected to MongoDB!");
  } finally {
    // Ensures that the client will close when you finish/error
    // await client.close();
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

  const existingUser = await db.collection("users").findOne({ uid });
  if (existingUser) return res.status(200).send(existingUser);

  const newUser = {
    uid,
    name,
    email,
    role: role.toLowerCase(), 
    coins: parseInt(coins),   
    photoURL,
    createdAt: new Date(),
  };

  await db.collection("users").insertOne(newUser);
  res.status(201).send(newUser);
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

// GET single user
app.get("/users/:uid", async (req, res) => {
  const uid = req.params.uid;
  const user = await db.collection("users").findOne({ uid });
  if (!user) return res.status(404).send({ error: "User not found" });
  res.send(user);
});


app.get("/top-workers", async (req, res) => {
  try {
    const topWorkers = await db.collection("users")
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

// Get user by email
app.get("/users/:email", async (req, res) => {
  const email = req.params.email;
  const user = await usersCollection.findOne({ email });
  res.send(user);
});

// Update user role
app.patch("/users/deduct-coins/:email", async (req, res) => {
  const email = req.params.email;
  const { amount } = req.body;
  const result = await usersCollection.updateOne(
    { email },
    { $inc: { coins: -amount } }
  );
  res.send(result);
});


// Get all tasks
app.post("/tasks", async (req, res) => {
  const task = req.body;
  const result = await tasksCollection.insertOne(task);
  res.send(result);
});



// Test route
app.get("/", (req, res) => {
  res.send("TaskHive server is running");
});

// Start server
app.listen(port, () => {
  console.log(`Server is listening on port ${port}`);
});
