const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");
const { MongoClient, ServerApiVersion, ObjectId } = require("mongodb");
// Load env variables
dotenv.config();

const app = express();
const port = process.env.PORT || 5000;
const stripe = require("stripe")(process.env.DB_Stripe_Key);

var admin = require("firebase-admin");
const decoded=Buffer.from(process.env.DB_Verification_Key, 'base64').toString('utf8');

var serviceAccount = JSON.parse(decoded);

admin.initializeApp({
  credential: admin.credential.cert(serviceAccount)
});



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
const paymentCollection = db.collection("payment");
const withdrawalsCollection = db.collection("withdrawals");
const submissionCollection = db.collection("submission");
const paymentHistoryCollection = db.collection("paymentHistory");
const notificationCollection = db.collection("notification");


// middleware
// middleware for verifying Token
const verifyToken = async (req, res, next) => {
  const authHeader = req.headers.authorization;
  console.log("Authorization Header:", authHeader);

  // Check if the Authorization header exists and starts with 'Bearer '
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      error: 'Unauthorized',
      message: 'Authorization header missing or invalid format'
    });
  }

  // Extract token
  const token = authHeader.split(' ')[1];

  try {
    // Verify the token using Firebase Admin
    const decoded = await admin.auth().verifyIdToken(token);
    req.user = decoded;
    console.log('Token verified successfully:', decoded);
    next();
  } catch (error) {
    // console.error('Token verification failed:', error.message);
    return res.status(403).json({
      error: 'Forbidden',
      message: 'Invalid or expired token'
    });
  }
      // next();
};

// middleware for email checking

const verifyTokenEmail = (req, res, next) => {
  try {
    // console.log("Decoded User:", req.user);
    // console.log("Email from query:", req.query.email);  
    const decoded = req.user; 

    if (!decoded || decoded.email !== req.query.email) {
      return res.sendStatus(401); // Unauthorized
    }

    next();
  } catch (error) {
    // console.error('verifyTokenEmail Error:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
    // next();
};
// middleware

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
app.get("/users",verifyToken,verifyTokenEmail, async (req, res) => {
  try {
    const users = await usersCollection.find({}).toArray();
    res.status(200).json(users);
  } catch (error) {
    console.error("Error fetching users:", error);
    res.status(500).json({ error: "Failed to fetch users" });
  }
});

// Get single user by UID or name (for worker coin update)
app.get("/users/:identifier", async (req, res) => {
  try {
    const identifier = req.params.identifier;
    const user = await usersCollection.findOne({
      $or: [{ uid: identifier }, { name: identifier }],
    });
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

// Deduct coins from user
app.patch("/patchDeductUserCoin",verifyToken,verifyTokenEmail, async (req, res) => {
  try {
    const email = req.query.email;
    const { amount } = req.body;
    if (!amount || amount < 0) {
      return res.status(400).json({ error: "Invalid amount" });
    }
    const result = await usersCollection.updateOne(
      { email },
      { $inc: { coins: -parseInt(amount) } }
    );
    if (result.modifiedCount === 0) {
      return res
        .status(404)
        .json({ error: "User not found or no changes made" });
    }
    res.status(200).json(result);
  } catch (error) {
    console.error("Error deducting coins:", error);
    res.status(500).json({ error: "Failed to deduct coins" });
  }
});

// Add coins to user (purchase or approve)
app.patch("/users/:identifier", async (req, res) => {
  try {
    const identifier = req.params.identifier;
    const { amount } = req.body;
    if (!amount || amount < 0) {
      return res.status(400).json({ error: "Invalid amount" });
    }
    const result = await usersCollection.updateOne(
      { $or: [{ uid: identifier }, { name: identifier }] },
      { $inc: { coins: parseInt(amount) } }
    );
    if (result.modifiedCount === 0) {
      return res
        .status(404)
        .json({ error: "User not found or no changes made" });
    }
    res.status(200).json(result);
  } catch (error) {
    console.error("Error adding coins:", error);
    res.status(500).json({ error: "Failed to add coins" });
  }
});

// Get top workers
app.get("/topWorkers", async (req, res) => {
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
app.post("/postAddTask",verifyToken,verifyTokenEmail, async (req, res) => {
  try {
    console.log(req.query.email, 'added task')
    const task = {
      ...req.body,
      created_at: new Date(req.body.created_at),
      completion_date: new Date(req.body.completion_date),
      is_completed: false,
    };
    const result = await tasksCollection.insertOne(task);
    res.status(201).json(result);
  } catch (error) {
    console.error("Error creating task:", error);
    res.status(500).json({ error: "Failed to create task" });
  }
});

// Get available tasks (required_workers > 0)
app.get("/tasks/available",verifyToken,verifyTokenEmail, async (req, res) => {
  try {
    const tasks = await tasksCollection
      .find({
        $expr: {
          $gt: [{ $toInt: "$required_workers" }, 0], // Convert string to number
        },
      })
      .sort({ completion_date: -1 })
      .toArray();

    res.status(200).json(tasks);
  } catch (error) {
    console.error("Error fetching available tasks:", error);
    res.status(500).json({ error: "Failed to fetch tasks" });
  }
});

// Get single task by ID
app.get("/tasks/:id", verifyToken,verifyTokenEmail, async (req, res) => {
  try {
    const taskId = req.params.id;
    const task = await tasksCollection.findOne({ _id: new ObjectId(taskId) });
    if (!task) return res.status(404).json({ error: "Task not found" });
    res.status(200).send(task);
  } catch (error) {
    console.error("Error fetching task:", error);
    res.status(500).json({ error: "Failed to fetch task" });
  }
});

// Update a task (including submissions)
// app.patch("/tasks/:id", async (req, res) => {
//   try {
//     const taskId = req.params.id;
//     const updates = req.body;

//     const allowedUpdates = {
//       task_title: updates.task_title,
//       task_detail: updates.task_detail,
//       submission_info: updates.submission_info,
//       is_completed: updates.is_completed,
//       required_workers: updates.required_workers,
//       submissions: updates.submissions,
//     };

//     Object.keys(allowedUpdates).forEach(
//       (key) => allowedUpdates[key] === undefined && delete allowedUpdates[key]
//     );

//     const result = await tasksCollection.updateOne(
//       { _id: new ObjectId(taskId) },
//       { $set: allowedUpdates }
//     );

//     if (result.modifiedCount === 0) {
//       return res.status(404).json({ error: "Task not found or no changes made" });
//     }
//     res.status(200).json(result);
//   } catch (error) {
//     console.error("Error updating task:", error);
//     res.status(500).json({ error: "Failed to update task" });
//   }
// });

// Delete a task
app.delete("/tasks/:id", verifyToken,verifyTokenEmail, async (req, res) => {
  try {
    const taskId = req.params.id;
    const result = await tasksCollection.deleteOne({
      _id: new ObjectId(taskId),
    });

    if (result.deletedCount === 0) {
      return res.status(404).json({ error: "Task not found" });
    }
    res.status(200).json(result);
  } catch (error) {
    console.error("Error deleting task:", error);
    res.status(500).json({ error: "Failed to delete task" });
  }
});

// Patch the task
app.patch("/tasks/:id",verifyToken,verifyTokenEmail, async (req, res) => {
  try {
    const taskId = req.params.id;
    const updateData = req.body;

    // Only allow specific fields to be updated (for safety)
    const allowedUpdates = {
      task_title: updateData.task_title,
      task_detail: updateData.task_detail,
      submission_info: updateData.submission_info,
    };

    const result = await tasksCollection.updateOne(
      { _id: new ObjectId(taskId) },
      { $set: allowedUpdates }
    );

    if (result.modifiedCount > 0) {
      res.status(200).json({
        message: "Task updated successfully",
        modifiedCount: result.modifiedCount,
      });
    } else {
      res.status(200).json({
        message: "No changes made to the task",
        modifiedCount: result.modifiedCount,
      });
    }
  } catch (error) {
    console.error("Error updating task:", error);
    res.status(500).json({ error: "Failed to update task" });
  }
});

// Get buyer statistics
app.get("/stats/buyer",verifyToken,verifyTokenEmail, async (req, res) => {
  try {
    const email = req.query.email;

    if (!email) {
      return res.status(400).json({ error: "Email is required" });
    }

    const tasks = await tasksCollection.find({ buyer_email: email }).toArray();

    const totalTasks = tasks.length;

    // Pending task count: sum of required_workers where task is not completed
    const pendingTasks = tasks
      .filter((task) => task.is_completed === false)
      .reduce((sum, task) => sum + (task.required_workers || 0), 0);

    // Total payment: sum of total_cost where task is completed
    const totalPaid = tasks
      .filter((task) => task.is_completed === true)
      .reduce((sum, task) => sum + (task.total_cost || 0), 0);

    res.status(200).json({
      totalTasks,
      pendingTasks,
      totalPaid,
    });
  } catch (error) {
    console.error("Error fetching buyer stats:", error);
    res.status(500).json({ error: "Failed to fetch buyer statistics" });
  }
});

// Get submissions by worker email
// app.get("/tasks/submissions/:workerEmail", async (req, res) => {
//   try {
//     const workerEmail = req.params.workerEmail;
//     const tasks = await tasksCollection
//       .find({ "submissions.worker_email": workerEmail })
//       .toArray();
//     res.status(200).json(tasks);
//   } catch (error) {
//     console.error("Error fetching submissions:", error);
//     res.status(500).json({ error: "Failed to fetch submissions" });
//   }
// });


// Create a new withdrawal request
// app.post("/withdrawals", async (req, res) => {
//   try {
//     const withdrawal = {
//       ...req.body,
//       withdraw_date: new Date(req.body.withdraw_date),
//     };
//     const result = await withdrawalsCollection.insertOne(withdrawal);
//     await usersCollection.updateOne(
//       { email: withdrawal.worker_email },
//       { $inc: { coins: -withdrawal.withdrawal_coin } }
//     );
//     res.status(201).json(result);
//   } catch (error) {
//     console.error("Error creating withdrawal:", error);
//     res.status(500).json({ error: "Failed to process withdrawal" });
//   }
// });

// Get worker statistics
app.get("/tasks/stats/worker/:workerEmail",verifyToken,verifyTokenEmail, async (req, res) => {
  try {
    const workerEmail = req.params.workerEmail;
    const tasks = await tasksCollection
      .find({ "submissions.worker_email": workerEmail })
      .toArray();

    const totalSubmissions = await submissionCollection.countDocuments({
      worker_email: workerEmail,
    });
    const pendingSubmissions = await submissionCollection.countDocuments({
      worker_email: workerEmail,
      submission_status: "pending",
    });

    const result = await paymentHistoryCollection
      .aggregate([
        { $match: { worker_email: workerEmail } },
        {
          $group: {
            _id: null,
            totalEarnings: { $sum: "$payable_amount" },
          },
        },
      ])
      .toArray();

    const totalEarnings = result[0]?.totalEarnings || 0;

    res
      .status(200)
      .json({ totalSubmissions, pendingSubmissions, totalEarnings });
  } catch (error) {
    console.error("Error fetching worker stats:", error);
    res.status(500).json({ error: "Failed to fetch statistics" });
  }
});

// get the getTheBuyerAddedTask
app.get("/getTheBuyerAddedTask", verifyToken,verifyTokenEmail, async (req, res) => {
  const email = req.query.email;
  console.log(email);

  const result = await tasksCollection.find({ buyer_email: email }).toArray();
  console.log(result);
  res.send(result);
});

// get the getPendingSubmission
app.get("/submissions/pending",verifyToken,verifyTokenEmail, async (req, res) => {
  const buyerEmail = req.query.email;
  try {
    const tasks = await submissionCollection
      .find({ buyer_email: buyerEmail, submission_status: "pending" })
      .toArray();

    res.send(tasks);
  } catch (error) {
    console.error("Error fetching pending submissions:", error);
    res.status(500).send({ error: "Internal server error" });
  }
});

// patch the patchApproveTheSession
app.patch("/submission/approve",verifyToken,verifyTokenEmail, async (req, res) => {
  const { taskId, worker_email, payment_email } = req.body;

  try {
    // Step 1: Update submission status
    const submissionUpdate = await submissionCollection.updateOne(
      { task_id: taskId, worker_email },
      { $set: { submission_status: "approved" } }
    );

    // Step 2: Get approved submission
    const approvedSubmission = await submissionCollection.findOne({
      task_id: taskId,
      worker_email,
    });

    if (!approvedSubmission) {
      return res.status(404).json({ error: "Submission not found" });
    }

    // Step 3: Log payment history
    const paymentHistory = await paymentHistoryCollection.insertOne({
      ...approvedSubmission,
      payment_email,
    });

    // Step 4: Add coins to worker
    const payableAmount = parseFloat(approvedSubmission.payable_amount || 0);
    const coinUpdate = await usersCollection.updateOne(
      { email: worker_email },
      { $inc: { coins: payableAmount } }
    );

    // Step 5: Get task details (for task title and buyer name)
    const task = await tasksCollection.findOne({ _id: new ObjectId(taskId) });

    // Step 6: Mark task as completed
    await tasksCollection.updateOne(
      { _id: new ObjectId(taskId) },
      { $set: { is_completed: true } }
    );

    // Step 7: Get buyer name
    const buyer = await usersCollection.findOne({ email: payment_email });

    // Step 8: Insert notification
    await notificationCollection.insertOne({
      message: `You have earned $${payableAmount} from ${buyer?.name || 'a buyer'} for completing "${task?.task_title || 'a task'}".`,
      toEmail: worker_email,
      actionRoute: "/dashboard/mysubmissions",
      time: new Date()
    });

    // Step 9: Respond
    res.status(200).json({
      success: true,
      message: "Submission approved successfully",
      updatedCoins: payableAmount,
      modified: true
    });
  } catch (err) {
    console.error("Approve submission error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

// patch the patchRejectTheSession
app.patch("/submission/reject",verifyToken,verifyTokenEmail, async (req, res) => {
  const { taskId, worker_email, buyer_name, task_title } = req.body;

  try {
    // Step 1: Reject submission
    const updateResult = await submissionCollection.updateOne(
      { task_id: taskId, worker_email },
      {
        $set: {
          submission_status: "rejected",
        },
      }
    );

    // Step 2: Increase required_workers
    const increaseResult = await tasksCollection.updateOne(
      { _id: new ObjectId(taskId) },
      { $inc: { required_workers: 1 } }
    );

    // ✅ Step 3: Insert Notification
    const notification = {
      message: `Your submission for "${task_title}" has been rejected by ${buyer_name}.`,
      toEmail: worker_email,
      actionRoute: "/dashboard/mysubmissions",
      time: new Date(),
    };

    await notificationCollection.insertOne(notification);

    res.send({
      modified: updateResult.modifiedCount > 0 && increaseResult.modifiedCount > 0,
    });
  } catch (err) {
    console.error("Reject submission error:", err);
    res.status(500).send({ error: "Internal server error" });
  }
});

// create payment intent
app.post("/create-payment-intent", async (req, res) => {
  const { amount } = req.body;

  try {
    const paymentIntent = await stripe.paymentIntents.create({
      amount: amount * 100, // Convert to cents
      currency: "usd",
      payment_method_types: ["card"],
    });

    res.send({ clientSecret: paymentIntent.client_secret });
  } catch (err) {
    console.error("Error creating payment intent:", err);
    res.status(500).send({ error: err.message });
  }
});

// patch the patchTheUserCoin
app.patch("/patchTheUserCoin",verifyToken,verifyTokenEmail, async (req, res) => {
  const email = req.query.email;
  const { coin } = req.body;

  if (!email || coin === undefined) {
    return res.status(400).json({ error: "Email and coin are required" });
  }

  try {
    const result = await usersCollection.updateOne(
      { email },
      { $inc: { coins: parseInt(coin) } } // ✅ increment coins
    );

    if (result.modifiedCount > 0) {
      res.status(200).json({ message: "Coins added successfully", result });
    } else {
      res.status(404).json({ error: "User not found or no changes made" });
    }
  } catch (error) {
    console.error("Error adding coins:", error);
    res.status(500).json({ error: "Internal server error" });
  }
});

// post the postThePaymentHistory
app.post("/postThePaymentHistory", verifyToken,verifyTokenEmail, async (req, res) => {
  const { info } = req.body; // Destructure info from body

  try {
    const result = await paymentCollection.insertOne({ ...info }); // Spread into root level
    res.status(201).json({ message: "Payment history saved", result });
  } catch (error) {
    console.error("Error saving payment history:", error);
    res.status(500).json({ error: "Failed to save payment history" });
  }
});

// get the getThePaymentHistory
app.get("/getThePaymentHistory",verifyToken,verifyTokenEmail, async (req, res) => {
  const email = req.query.email;

  try {
    const result = await paymentHistoryCollection
      .find({ payment_email: email })
      .toArray();
    res.send(result);
  } catch (error) {
    console.error("Error saving payment history:", error);
    res.status(500).json({ error: "Failed to save payment history" });
  }
});

// GET /admin/homeData
app.get("/admin/homeData",verifyToken,verifyTokenEmail, async (req, res) => {
  try {
    const totalWorkers = await usersCollection.countDocuments({
      role: "worker",
    });
    const totalBuyers = await usersCollection.countDocuments({ role: "buyer" });
    const totalCoinAgg = await usersCollection
      .aggregate([{ $group: { _id: null, sumCoins: { $sum: "$coins" } } }])
      .toArray();
    const totalCoins = totalCoinAgg[0]?.sumCoins || 0;
    const totalPayments = await paymentCollection.countDocuments({});

    const pendingWithdrawals = await withdrawalsCollection
      .find({ status: "pending" })
      .toArray();

    res.json({
      totalWorkers,
      totalBuyers,
      totalCoins,
      totalPayments,
      pendingWithdrawals,
    });
    // res.json({ totalWorkers, totalBuyers, totalCoins, totalPayments });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to fetch admin data" });
  }
});

// PATCH /admin/withdrawals/:id/approve
app.patch("/admin/withdrawals",verifyToken,verifyTokenEmail, async (req, res) => {
  try {
    console.log(req.query.email);
    const id = new ObjectId(req.query.withdrawalId);
    const { worker_email, worker_name, withdrawal_coin } = req.body;

    const withdrawal = await withdrawalsCollection.findOne({ _id: id });

    if (!withdrawal || withdrawal.status !== "pending") {
      return res.status(400).json({ error: "Invalid withdrawal" });
    }

    // Step 1: Mark as approved
    await withdrawalsCollection.updateOne(
      { _id: id },
      { $set: { status: "approved" } }
    );

    // Step 2: Deduct worker's coins
    await usersCollection.updateOne(
      { email: worker_email },
      { $inc: { coins: -withdrawal_coin } }
    );

    // ✅ Step 3: Insert Notification
    const notification = {
      message: `Your withdrawal of ${withdrawal_coin} coins has been approved.`,
      toEmail: worker_email,
      actionRoute: "/dashboard",
      time: new Date(),
    };

    await notificationCollection.insertOne(notification);

    res.json({ success: true });
  } catch (err) {
    console.error("Approve withdrawal error:", err);
    res.status(500).json({ error: "Failed to approve withdrawal" });
  }
});

// get the users
app.get("/users", async (req, res) => {
  try {
    const result = await usersCollection.find().toArray();
    res.send(result);
  } catch (error) {
    res.status(500).json({ error: "Failed to get users" });
  }
});

// delete the users
app.delete("/users/:id",verifyToken,verifyTokenEmail, async (req, res) => {
  try {
        console.log(req.query.email, 'delete user')
    const id = req.params.id;
    const result = await usersCollection.deleteOne({ _id: new ObjectId(id) });

    if (result.deletedCount > 0) {
      res.status(200).json({ message: "User deleted" });
    } else {
      res.status(404).json({ error: "User not found" });
    }
  } catch (error) {
    res.status(500).json({ error: "Failed to delete user" });
  }
});

// update the userrole
app.patch("/updateUserRole/:id",verifyToken,verifyTokenEmail, async (req, res) => {
  try {
    console.log(req.query.email, 'update user')
    const id = req.params.id;
    const { role } = req.body;

    const result = await usersCollection.updateOne(
      { _id: new ObjectId(id) },
      { $set: { role } }
    );

    if (result.modifiedCount > 0) {
      res.status(200).json({ message: "Role updated" });
    } else {
      res.status(404).json({ error: "User not found or role unchanged" });
    }
  } catch (error) {
    res.status(500).json({ error: "Failed to update role" });
  }
});

// get the admin task
app.get("/admin/tasks",verifyToken,verifyTokenEmail, async (req, res) => {
  try {
    console.log(req.query.email);
    const tasks = await tasksCollection.find().toArray();
    res.status(200).json(tasks);
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch tasks" });
  }
});

// delete the tasks
app.delete("/admin/tasks/:id",verifyToken,verifyTokenEmail, async (req, res) => {
  try {
    console.log(req.query.email);
    const id = req.params.id;
    const result = await tasksCollection.deleteOne({ _id: new ObjectId(id) });

    if (result.deletedCount > 0) {
      res.status(200).json({ message: "Task deleted" });
    } else {
      res.status(404).json({ error: "Task not found" });
    }
  } catch (error) {
    res.status(500).json({ error: "Failed to delete task" });
  }
});

// post the withdrawal
app.post("/withdrawals",verifyToken,verifyTokenEmail, async (req, res) => {
  try {
    const withdrawal = req.body;

    if (!withdrawal.worker_email || withdrawal.withdrawal_coin < 200) {
      return res.status(400).json({ error: "Invalid withdrawal request" });
    }

    const result = await withdrawalsCollection.insertOne(withdrawal);
    res.status(201).json({ message: "Withdrawal request saved", result });
  } catch (err) {
    console.error("Error posting withdrawal:", err);
    res.status(500).json({ error: "Internal Server Error" });
  }
});

// Get user by email for withdrawal
app.get("/usersWithdraw/:email",verifyToken,verifyTokenEmail, async (req, res) => {
  try {
    const email = req.params.email;
    const user = await usersCollection.findOne({ email });

    if (!user) return res.status(404).json({ error: "User not found" });

    res.status(200).json(user);
  } catch (err) {
    console.error("Error fetching user:", err);
    res.status(500).json({ error: "Internal Server Error" });
  }
});

// post the  tasksSubmission
app.post("/tasksSubmission",verifyToken,verifyTokenEmail, async (req, res) => {
  try {
    const submission = req.body;

    // Prevent duplicate submissions
    const exists = await submissionCollection.findOne({
      task_id: submission.task_id,
      worker_email: submission.worker_email,
    });

    if (exists) {
      return res.status(400).json({
        message: "You have already submitted this task. Cannot apply twice.",
      });
    }

    // Step 1: Insert new submission
    const result = await submissionCollection.insertOne(submission);

    // ✅ Step 2: Create notification for the Buyer
    const notification = {
      message: `${submission.worker_name} has submitted the task "${submission.task_title}" for review.`,
      toEmail: submission.buyer_email,
      actionRoute: "/dashboard/buyerhome",
      time: new Date(),
    };

    await notificationCollection.insertOne(notification);

    // Step 3: Return success
    res.status(201).json(result);
  } catch (error) {
    console.error("Error submitting task:", error);
    res.status(500).json({ error: "Failed to submit task" });
  }
});

// Get submissions by worker email
app.get("/getSumbitedTask",verifyToken,verifyTokenEmail, async (req, res) => {
  try {
    const workerEmail = req.query.email;

    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const skip = (page - 1) * limit;

    const totalCount = await submissionCollection.countDocuments({
      worker_email: workerEmail,
    });

    const result = await submissionCollection
      .find({ worker_email: workerEmail })
      .skip(skip)
      .limit(limit)
      .sort({ submission_date: -1 })
      .toArray();

    res.send({
      submissions: result,
      total: totalCount,
    });
  } catch (error) {
    console.error("Error fetching submissions:", error);
    res.status(500).json({ error: "Failed to fetch submissions" });
  }
});

// patch the patchTheRefundTheCoins
app.patch("/patchTheRefundTheCoins",verifyToken,verifyTokenEmail, async (req, res) => {
  try {
    const email = req.query.email;
    const { amount } = req.body;
    console.log(amount);

    if (!email || typeof amount !== "number") {
      return res.status(400).json({ error: "Invalid email or amount" });
    }

    const result = await usersCollection.updateOne(
      { email: email },
      { $inc: { coins: amount } }
    );

    console.log(result);
    if (result.modifiedCount > 0) {
      res.status(200).json({
        message: `Coins refunded successfully to ${email}`,
        refunded: amount,
      });
    } else {
      res.status(404).json({ error: "User not found or no update made" });
    }
  } catch (error) {
    console.error("Refund coins error:", error);
    res.status(500).json({ error: "Failed to refund coins" });
  }
});

// GET /submissions/approved/:email
app.get("/submissions/approved/:email",verifyToken,verifyTokenEmail, async (req, res) => {
  try {
    const email = req.params.email;
    const approved = await submissionCollection
      .find({ worker_email: email, submission_status: "approved" })
      .toArray();
    res.send(approved);
  } catch (error) {
    console.error(error);
    res.status(500).send({ error: "Failed to fetch approved submissions" });
  }
});

// get the getUserNotification
app.get("/notifications/:email", async (req, res) => {
  const userEmail = req.params.email;
  try {
    const notifications = await notificationCollection
      .find({ toEmail: userEmail })
      .sort({ time: -1 })
      .toArray();
    res.send(notifications);
  } catch (err) {
    console.error("Notification fetch error:", err);
    res.status(500).send({ error: "Internal server error" });
  }
});

// patch the patchTheRefundTheCoins
app.get("/getAllSubmit", async (req, res) => {
  const result = await tasksCollection.find().toArray();
  res.send(result);
});

// get the user
app.get("/getTheData", async (req, res) => {
  const result = await notificationCollection.find().toArray();
  res.send(result);
});
// get the user
app.get("/getTheUserData", async (req, res) => {
  const result = await tasksCollection.find({}).toArray();
  // const result = await submissionCollection.deleteMany({});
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