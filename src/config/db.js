import mongoose from 'mongoose';

const connectDB = async () => {
  try {
    const conn = await mongoose.connect(process.env.MONGO_URI);
    console.log(`Database Connected - ${conn.connection.name} !!`);
  } catch (error) {
    console.log(`Error in database connection ${error}`);
    throw error;
  }
}

export default connectDB;