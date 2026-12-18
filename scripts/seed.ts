import dotenv from "dotenv";
import bcrypt from "bcryptjs";

// Next.js loads .env.local automatically, but standalone scripts do not.
// Load it before importing the database module, which captures MONGODB_URI.
dotenv.config({ path: ".env.local" });
dotenv.config({ path: ".env" });

async function seed(){
const { connectDb } = await import("../src/lib/db");
const { Assignment, Attendance, Cohort, Institution, Module, Notification, Session, Submission, User } = await import("../src/lib/models");
await connectDb();
// Remove the previous demo institution and everything that belonged to it, so repeated seeding leaves no orphans.
await Promise.all([Institution.deleteMany({slug:"northstar-demo"}),User.deleteMany({email:/@cohortly\.dev$/})]);
const live=await Institution.distinct("_id");
const orphaned={institutionId:{$nin:live}};
await Promise.all([Cohort,Module,Session,Assignment,Submission,User].map(m=>m.deleteMany(orphaned)));
await Attendance.deleteMany({sessionId:{$nin:await Session.distinct("_id")}});
await Notification.deleteMany({userId:{$nin:await User.distinct("_id")}});
const institution=await Institution.create({name:"Northstar Institute of Technology",slug:"northstar-demo"});
const passwordHash=await bcrypt.hash("Cohortly@123",12);
await User.create({name:"Maya Rao",email:"admin@cohortly.dev",passwordHash,role:"ADMIN",institutionId:institution._id,status:"ACTIVE"});
const instructor=await User.create({name:"Arjun Mehta",email:"instructor@cohortly.dev",passwordHash,role:"INSTRUCTOR",institutionId:institution._id,status:"ACTIVE"});
const cohort=await Cohort.create({name:"DSA Spring 2027",code:"DSA27",institutionId:institution._id,startDate:new Date("2027-01-04"),endDate:new Date("2027-05-28"),status:"ACTIVE",instructorIds:[instructor._id]});
instructor.cohortId=cohort._id;await instructor.save();
const students=await User.create([{name:"Kavya Sharma",email:"student@cohortly.dev",passwordHash,role:"STUDENT",institutionId:institution._id,cohortId:cohort._id,status:"ACTIVE",leetcodeUsername:"kavya_codes",enrollmentDate:new Date()},{name:"Rohan Das",email:"rohan@cohortly.dev",passwordHash,role:"STUDENT",institutionId:institution._id,cohortId:cohort._id,status:"ACTIVE",leetcodeUsername:"rohan_dsa",enrollmentDate:new Date()},{name:"Meera Iyer",email:"meera@cohortly.dev",passwordHash,role:"STUDENT",institutionId:institution._id,cohortId:cohort._id,status:"ACTIVE",enrollmentDate:new Date()}]);
const modules=await Module.create([{institutionId:institution._id,name:"Arrays & Hashing",description:"Build fast lookup strategies and reason about contiguous data.",objectives:["Frequency maps","Prefix sums"],order:1,minimumVerified:2},{institutionId:institution._id,name:"Two Pointers",description:"Replace nested scans with coordinated pointer movement.",objectives:["Invariant design","Sorted input"],order:2,minimumVerified:2},{institutionId:institution._id,name:"Sliding Window",description:"Model evolving contiguous ranges efficiently.",objectives:["Fixed windows","Dynamic windows"],order:3,minimumVerified:3},{institutionId:institution._id,name:"Binary Search",description:"Search monotonic spaces and reason about boundaries.",order:4,minimumVerified:3},{institutionId:institution._id,name:"Trees",description:"Traverse, transform, and reason about hierarchical structures.",order:5,minimumVerified:4}]);
const now=Date.now();
// A finished session with a mixed register, so analytics and the leaderboard have something to show.
const past=await Session.create({institutionId:institution._id,cohortId:cohort._id,moduleId:modules[0]._id,instructorId:instructor._id,title:"Orientation and complexity refresher",startsAt:new Date(now-2*86400000),endsAt:new Date(now-2*86400000+5400000),location:"Lab 3",status:"COMPLETED",resources:[{title:"Big-O cheat sheet",url:"https://www.bigocheatsheet.com/",kind:"LINK",published:true}]});
await Attendance.create([{sessionId:past._id,studentId:students[0]._id,status:"PRESENT",source:"QR",markedAt:past.startsAt},{sessionId:past._id,studentId:students[1]._id,status:"LATE",source:"QR",markedAt:new Date(past.startsAt.getTime()+15*60000)},{sessionId:past._id,studentId:students[2]._id,status:"ABSENT",source:"SYSTEM",markedAt:past.endsAt}]);
await Session.create([{institutionId:institution._id,cohortId:cohort._id,moduleId:modules[0]._id,instructorId:instructor._id,title:"Arrays warm-up (in progress)",description:"Started a few minutes ago so attendance can be tried right after seeding.",startsAt:new Date(now-5*60000),endsAt:new Date(now+85*60000),location:"Lab 3"},{institutionId:institution._id,cohortId:cohort._id,moduleId:modules[0]._id,instructorId:instructor._id,title:"Hash maps as a design tool",description:"Patterns for counts, membership, and complements.",startsAt:new Date(now+86400000),endsAt:new Date(now+90000000),location:"Lab 3",preparation:"Review array complexity and solve Contains Duplicate."},{institutionId:institution._id,cohortId:cohort._id,moduleId:modules[1]._id,instructorId:instructor._id,title:"Two pointers and invariants",startsAt:new Date(now+3*86400000),endsAt:new Date(now+3*86400000+5400000),location:"Room 204",preparation:"Bring one brute-force solution to optimize."},{institutionId:institution._id,cohortId:cohort._id,moduleId:modules[2]._id,instructorId:instructor._id,title:"Dynamic sliding windows",startsAt:new Date(now+6*86400000),endsAt:new Date(now+6*86400000+5400000),location:"Lab 3"}]);
const assignment=await Assignment.create({institutionId:institution._id,cohortId:cohort._id,moduleId:modules[0]._id,title:"Array foundations",deadline:new Date(now+5*86400000),instructions:"Submit your cleanest accepted approach.",problems:[{title:"Two Sum",url:"https://leetcode.com/problems/two-sum/",difficulty:"EASY",points:10},{title:"Group Anagrams",url:"https://leetcode.com/problems/group-anagrams/",difficulty:"MEDIUM",points:20}]});
await Submission.create({institutionId:institution._id,cohortId:cohort._id,assignmentId:assignment._id,problemId:assignment.problems[0]._id,studentId:students[0]._id,language:"PYTHON",status:"APPROVED",versions:[{code:"def twoSum(nums, target):\n    seen = {}\n    for i, n in enumerate(nums):\n        if target - n in seen: return [seen[target-n], i]\n        seen[n] = i",explanation:"A hash map stores the index of each visited value.",submittedAt:new Date()}],evaluation:{marks:92,comments:"Clear invariant and complexity analysis.",evaluatorId:instructor._id,evaluatedAt:new Date()}});
await Submission.create({institutionId:institution._id,cohortId:cohort._id,assignmentId:assignment._id,problemId:assignment.problems[0]._id,studentId:students[1]._id,language:"JAVASCRIPT",status:"AWAITING_INSTRUCTOR_REVIEW",versions:[{code:"function twoSum(nums, target) {\n  for (let i = 0; i < nums.length; i++)\n    for (let j = i + 1; j < nums.length; j++)\n      if (nums[i] + nums[j] === target) return [i, j];\n}",explanation:"Checks every pair.",submittedAt:new Date()}]});
await Assignment.create({institutionId:institution._id,cohortId:cohort._id,moduleId:modules[0]._id,title:"Hashing practice (peer reviewed)",deadline:new Date(now+7*86400000),instructions:"A classmate reviews your solution before your instructor does.",peerReview:true,problems:[{title:"Contains Duplicate",url:"https://leetcode.com/problems/contains-duplicate/",difficulty:"EASY",points:10},{title:"Valid Anagram",url:"https://leetcode.com/problems/valid-anagram/",difficulty:"EASY",points:10}]});
await Notification.create({userId:students[0]._id,type:"EVALUATION",title:"Your solution was approved",message:"Clear invariant and complexity analysis.",link:"/submissions"});
console.log("Seed complete. Sign in with admin@cohortly.dev / Cohortly@123");process.exit(0)}
seed().catch(e=>{console.error(e);process.exit(1)});
