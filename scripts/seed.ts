import dotenv from "dotenv";
import bcrypt from "bcryptjs";

// Next.js loads .env.local automatically, but standalone scripts do not.
// Load it before importing the database module, which captures MONGODB_URI.
dotenv.config({ path: ".env.local" });
dotenv.config({ path: ".env" });

async function seed(){
// The seed deletes data. Refuse to touch anything but a local database unless explicitly allowed.
const target=process.env.MONGODB_URI??"";
if(!/^mongodb:\/\/([^@/]*@)?(localhost|127\.0\.0\.1)[:/]/.test(target)&&process.env.SEED_ALLOW_REMOTE!=="1"){console.error("Refusing to seed: MONGODB_URI is not a local database. Set SEED_ALLOW_REMOTE=1 only if you really mean to.");process.exit(1);}
const { connectDb } = await import("../src/lib/db");
const { Absence, Announcement, Assignment, Quiz, QuizAttempt, Attendance, Audit, Cohort, Course, DailySolve, Institution, Module, Notification, Post, Practice, Reminder, Session, Submission, User } = await import("../src/lib/models");
await connectDb();
// Remove the previous demo institution and everything that belonged to it, so repeated seeding leaves no orphans.
// Module positions are unique per course now; remove the older institution-wide rule if this database still has it.
await Module.collection.dropIndex("institutionId_1_order_1").catch(()=>undefined);
await Module.syncIndexes().catch(()=>undefined);
await Promise.all([Institution.deleteMany({slug:"northstar-demo"}),User.deleteMany({email:/@cohortly\.dev$/})]);
const live=await Institution.distinct("_id");
const orphaned={institutionId:{$nin:live}};
await Promise.all([Quiz,QuizAttempt,Announcement,Cohort,Course,Module,Session,Assignment,Submission,User,Audit,Post,Absence,Practice,DailySolve].map(m=>m.deleteMany(orphaned)));
await Reminder.deleteMany({});
await Attendance.deleteMany({sessionId:{$nin:await Session.distinct("_id")}});
await Notification.deleteMany({userId:{$nin:await User.distinct("_id")}});
// Late work is accepted for two days at a 25% points penalty, so the late policy can be seen in the demo.
const institution=await Institution.create({name:"Northstar Institute of Technology",slug:"northstar-demo",settings:{lateSubmissionDays:2,latePenaltyPercent:25}});
const passwordHash=await bcrypt.hash("Cohortly@123",12);
await User.create({name:"Maya Rao",email:"admin@cohortly.dev",passwordHash,role:"ADMIN",institutionId:institution._id,status:"ACTIVE"});
const instructor=await User.create({name:"Arjun Mehta",email:"instructor@cohortly.dev",passwordHash,role:"INSTRUCTOR",institutionId:institution._id,status:"ACTIVE"});
const dsa=await Course.create({institutionId:institution._id,name:"Data Structures and Algorithms",description:"Core patterns for coding interviews."});
const web=await Course.create({institutionId:institution._id,name:"Web Development with React",description:"An example second course with its own rubric and levels.",rubric:[{key:"works-as-specified",label:"Works as specified",max:50},{key:"code-quality",label:"Code quality",max:30},{key:"design",label:"Design",max:20}],levelNames:["Newcomer","Markup Maker","Component Crafter","State Tamer","Hook Handler"]});
await Module.create({institutionId:institution._id,courseId:web._id,name:"HTML, CSS and layout",description:"Structure and style pages that work on any screen.",objectives:["Semantic HTML","Flexbox and grid"],order:1,minimumVerified:1});
const cohort=await Cohort.create({courseId:dsa._id,name:"DSA Spring 2027",code:"DSA27",institutionId:institution._id,startDate:new Date("2027-01-04"),endDate:new Date("2027-05-28"),status:"ACTIVE",instructorIds:[instructor._id]});
instructor.cohortId=cohort._id;await instructor.save();
const students=await User.create([{name:"Kavya Sharma",email:"student@cohortly.dev",passwordHash,role:"STUDENT",institutionId:institution._id,cohortId:cohort._id,status:"ACTIVE",leetcodeUsername:"kavya_codes",enrollmentDate:new Date(Date.now()-30*86400000)},{name:"Rohan Das",email:"rohan@cohortly.dev",passwordHash,role:"STUDENT",institutionId:institution._id,cohortId:cohort._id,status:"ACTIVE",leetcodeUsername:"rohan_dsa",enrollmentDate:new Date(Date.now()-30*86400000)},{name:"Meera Iyer",email:"meera@cohortly.dev",passwordHash,role:"STUDENT",institutionId:institution._id,cohortId:cohort._id,status:"ACTIVE",enrollmentDate:new Date(Date.now()-30*86400000)}]);
const modules=await Module.create([{institutionId:institution._id,name:"Arrays & Hashing",description:"Build fast lookup strategies and reason about contiguous data.",objectives:["Frequency maps","Prefix sums"],order:1,minimumVerified:2},{institutionId:institution._id,name:"Two Pointers",description:"Replace nested scans with coordinated pointer movement.",objectives:["Invariant design","Sorted input"],order:2,minimumVerified:2},{institutionId:institution._id,name:"Sliding Window",description:"Model evolving contiguous ranges efficiently.",objectives:["Fixed windows","Dynamic windows"],order:3,minimumVerified:3},{institutionId:institution._id,name:"Binary Search",description:"Search monotonic spaces and reason about boundaries.",order:4,minimumVerified:3},{institutionId:institution._id,name:"Trees",description:"Traverse, transform, and reason about hierarchical structures.",order:5,minimumVerified:4}]);
const now=Date.now();
// A small real PDF, stored the same way an instructor's upload would be, so the on-page viewer has something to show.
const pdf=(()=>{const lines=["Arrays and Hashing: class notes","","1. A hash map trades memory for O(1) average lookups.","2. Two Sum: store each value's index, look up target - value.","3. Count frequencies before you compare or group.","4. Prefix sums answer range questions in O(1) after O(n) setup."];
const text="BT /F1 20 Tf 60 760 Td ("+lines[0]+") Tj /F1 12 Tf "+lines.slice(1).map(l=>"0 -24 Td ("+l.replace(/[()\\]/g,"\\$&")+") Tj").join(" ")+" ET";
const objects=["<< /Type /Catalog /Pages 2 0 R >>","<< /Type /Pages /Kids [3 0 R] /Count 1 >>","<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>","<< /Length "+text.length+" >>\nstream\n"+text+"\nendstream","<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"];
let out="%PDF-1.4\n";const offsets:number[]=[];objects.forEach((o,i)=>{offsets.push(out.length);out+=(i+1)+" 0 obj\n"+o+"\nendobj\n";});
const xref=out.length;out+="xref\n0 6\n0000000000 65535 f \n"+offsets.map(o=>String(o).padStart(10,"0")+" 00000 n \n").join("")+"trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n"+xref+"\n%%EOF\n";return Buffer.from(out,"latin1");})();
const { objectStore, newStorageKey } = await import("../src/lib/storage");
const { Upload } = await import("../src/lib/models");
await Upload.deleteMany({institutionId:{$nin:await Institution.distinct("_id")}});
const pdfKey=newStorageKey(String(institution._id));await objectStore().put(pdfKey,pdf,"application/pdf");
const pdfUpload=await Upload.create({institutionId:institution._id,ownerId:instructor._id,moduleId:modules[0]._id,kind:"RESOURCE",key:pdfKey,filename:"arrays-and-hashing-notes.pdf",contentType:"application/pdf",size:pdf.length});
await Module.updateOne({_id:modules[0]._id},{notes:[{title:"Arrays and Hashing class notes",url:`/api/files/${pdfUpload._id}`,kind:"FILE",addedBy:instructor._id},{title:"Hashing cheat sheet (NeetCode roadmap)",url:"https://neetcode.io/roadmap",kind:"LINK",addedBy:instructor._id}],videos:[{title:"Two Sum walkthrough",youtubeId:"KLlXCFG5TnA",addedBy:instructor._id}],practice:[{title:"Valid Anagram",url:"https://leetcode.com/problems/valid-anagram/",difficulty:"EASY"},{title:"Top K Frequent Elements",url:"https://leetcode.com/problems/top-k-frequent-elements/",difficulty:"MEDIUM"},{title:"Longest Consecutive Sequence",url:"https://leetcode.com/problems/longest-consecutive-sequence/",difficulty:"MEDIUM"}]});
// A finished session with a mixed register, so analytics and the leaderboard have something to show.
const past=await Session.create({institutionId:institution._id,cohortId:cohort._id,moduleId:modules[0]._id,instructorId:instructor._id,title:"Orientation and complexity refresher",startsAt:new Date(now-2*86400000),endsAt:new Date(now-2*86400000+5400000),location:"Lab 3",status:"COMPLETED",resources:[{title:"Big-O cheat sheet",url:"https://www.bigocheatsheet.com/",kind:"LINK",published:true}]});
await Attendance.create([{sessionId:past._id,studentId:students[0]._id,status:"PRESENT",source:"QR",markedAt:past.startsAt},{sessionId:past._id,studentId:students[1]._id,status:"LATE",source:"QR",markedAt:new Date(past.startsAt.getTime()+15*60000)},{sessionId:past._id,studentId:students[2]._id,status:"ABSENT",source:"SYSTEM",markedAt:past.endsAt}]);
await Session.create([{institutionId:institution._id,cohortId:cohort._id,moduleId:modules[0]._id,instructorId:instructor._id,title:"Arrays warm-up (in progress)",description:"Started a few minutes ago so attendance can be tried right after seeding.",startsAt:new Date(now-5*60000),endsAt:new Date(now+85*60000),location:"Lab 3"},{institutionId:institution._id,cohortId:cohort._id,moduleId:modules[0]._id,instructorId:instructor._id,title:"Hash maps as a design tool",description:"Patterns for counts, membership, and complements.",startsAt:new Date(now+86400000),endsAt:new Date(now+90000000),location:"Lab 3",preparation:"Review array complexity and solve Contains Duplicate."},{institutionId:institution._id,cohortId:cohort._id,moduleId:modules[1]._id,instructorId:instructor._id,title:"Two pointers and invariants",startsAt:new Date(now+3*86400000),endsAt:new Date(now+3*86400000+5400000),location:"Room 204",preparation:"Bring one brute-force solution to optimize."},{institutionId:institution._id,cohortId:cohort._id,moduleId:modules[2]._id,instructorId:instructor._id,title:"Dynamic sliding windows",startsAt:new Date(now+6*86400000),endsAt:new Date(now+6*86400000+5400000),location:"Lab 3"}]);
const assignment=await Assignment.create({institutionId:institution._id,cohortId:cohort._id,moduleId:modules[0]._id,title:"Array foundations",deadline:new Date(now+5*86400000),instructions:"Submit your cleanest accepted approach.",problems:[{title:"Two Sum",url:"https://leetcode.com/problems/two-sum/",difficulty:"EASY",points:10},{title:"Group Anagrams",url:"https://leetcode.com/problems/group-anagrams/",difficulty:"MEDIUM",points:20}]});
await Submission.create({institutionId:institution._id,cohortId:cohort._id,assignmentId:assignment._id,problemId:assignment.problems[0]._id,studentId:students[0]._id,language:"PYTHON",status:"APPROVED",versions:[{code:"def twoSum(nums, target):\n    seen = {}\n    for i, n in enumerate(nums):\n        if target - n in seen: return [seen[target-n], i]\n        seen[n] = i",explanation:"A hash map stores the index of each visited value.",submittedAt:new Date()}],evaluation:{marks:92,rubric:[{key:"correctness",label:"Correctness",score:50,max:50},{key:"complexity",label:"Complexity",score:22,max:25},{key:"clarity",label:"Clarity",score:20,max:25}],comments:"Clear invariant and complexity analysis.",evaluatorId:instructor._id,evaluatedAt:new Date()}});
await Submission.create({institutionId:institution._id,cohortId:cohort._id,assignmentId:assignment._id,problemId:assignment.problems[0]._id,studentId:students[1]._id,language:"JAVASCRIPT",status:"AWAITING_INSTRUCTOR_REVIEW",versions:[{code:"function twoSum(nums, target) {\n  for (let i = 0; i < nums.length; i++)\n    for (let j = i + 1; j < nums.length; j++)\n      if (nums[i] + nums[j] === target) return [i, j];\n}",explanation:"Checks every pair.",submittedAt:new Date()}]});
await Assignment.create({institutionId:institution._id,cohortId:cohort._id,moduleId:modules[0]._id,title:"Hashing practice (peer reviewed)",deadline:new Date(now+7*86400000),instructions:"A classmate reviews your solution before your instructor does.",peerReview:true,problems:[{title:"Contains Duplicate",url:"https://leetcode.com/problems/contains-duplicate/",difficulty:"EASY",points:10},{title:"Valid Anagram",url:"https://leetcode.com/problems/valid-anagram/",difficulty:"EASY",points:10}]});
await Notification.create({userId:students[0]._id,type:"EVALUATION",title:"Your solution was approved",message:"Clear invariant and complexity analysis.",link:"/submissions"});
// Older work with a passed deadline and scored rubrics, so the analytics page can show who needs attention, topic mastery and rubric strengths.
const scored=(c:number,x:number,l:number)=>({marks:c+x+l,rubric:[{key:"correctness",label:"Correctness",score:c,max:50},{key:"complexity",label:"Complexity",score:x,max:25},{key:"clarity",label:"Clarity",score:l,max:25}],evaluatorId:instructor._id,evaluatedAt:new Date(now-4*86400000)});
const earlier=await Session.create({institutionId:institution._id,cohortId:cohort._id,moduleId:modules[0]._id,instructorId:instructor._id,title:"Welcome and setup",startsAt:new Date(now-9*86400000),endsAt:new Date(now-9*86400000+5400000),location:"Lab 3",status:"COMPLETED"});
await Attendance.create([{sessionId:earlier._id,studentId:students[0]._id,status:"PRESENT",source:"QR",markedAt:earlier.startsAt},{sessionId:earlier._id,studentId:students[1]._id,status:"PRESENT",source:"QR",markedAt:earlier.startsAt},{sessionId:earlier._id,studentId:students[2]._id,status:"ABSENT",source:"SYSTEM",markedAt:earlier.endsAt}]);
const warmup=await Assignment.create({institutionId:institution._id,cohortId:cohort._id,moduleId:modules[0]._id,title:"Warm-up set",deadline:new Date(now-3*86400000),instructions:"Two short problems to get started.",problems:[{title:"Running Sum of 1d Array",url:"https://leetcode.com/problems/running-sum-of-1d-array/",difficulty:"EASY",points:10},{title:"Majority Element",url:"https://leetcode.com/problems/majority-element/",difficulty:"EASY",points:10}]});
const attempt=(student:number,problem:number,status:string,code:string,evaluation?:ReturnType<typeof scored>,comments?:string)=>({institutionId:institution._id,cohortId:cohort._id,assignmentId:warmup._id,problemId:warmup.problems[problem]._id,studentId:students[student]._id,language:"PYTHON",status,versions:[{code,explanation:"Single pass.",submittedAt:new Date(now-5*86400000),...(evaluation?{evaluation:{...evaluation,comments}}:{})}],...(evaluation?{evaluation:{...evaluation,comments}}:{})});
await Submission.create([
  attempt(0,0,"APPROVED","def runningSum(nums):\n    for i in range(1, len(nums)):\n        nums[i] += nums[i - 1]\n    return nums\n",scored(48,24,14),"Correct and efficient. Name the invariant in your explanation."),
  attempt(1,0,"APPROVED","def runningSum(nums):\n    out = []\n    for i in range(len(nums)):\n        out.append(sum(nums[:i + 1]))\n    return out\n",scored(46,10,21),"Works, but this is quadratic. Carry the total forward instead."),
  attempt(1,1,"CHANGES_REQUESTED","def majorityElement(nums):\n    for n in nums:\n        if nums.count(n) > len(nums) // 2:\n            return n\n",scored(40,8,20),"Correct but O(n^2). Try a counter or Boyer-Moore."),
]);
await Announcement.create({institutionId:institution._id,cohortId:cohort._id,authorId:instructor._id,title:"Mock interviews start next week",body:"Sign-up sheet goes up on Monday. Bring one problem you found hard and be ready to talk through it.",pinned:true});
const quizQuestions=[
  {text:"What is the average time to look up a key in a hash map?",options:["O(1)","O(log n)","O(n)","O(n log n)"],answer:0,points:1},
  {text:"Which structure gives you the smallest element fastest?",options:["Stack","Min-heap","Queue","Hash set"],answer:1,points:1},
  {text:"Two pointers moving in from both ends needs the array to be…",options:["Reversed","Of even length","Sorted","Free of duplicates"],answer:2,points:2},
];
const quiz=await Quiz.create({institutionId:institution._id,cohortId:cohort._id,moduleId:modules[0]._id,createdBy:instructor._id,title:"Arrays and hashing check",instructions:"Five minutes, three questions. No notes.",timeLimitMinutes:5,status:"PUBLISHED",questions:quizQuestions});
await Quiz.create({institutionId:institution._id,cohortId:cohort._id,moduleId:modules[0]._id,createdBy:instructor._id,title:"Sliding window warm-up",status:"DRAFT",questions:quizQuestions.slice(0,2)});
const quizTakers=await User.find({institutionId:institution._id,cohortId:cohort._id,role:"STUDENT",email:{$ne:"student@cohortly.dev"}}).limit(3).lean();
await QuizAttempt.insertMany(quizTakers.map((s:{_id:unknown},i:number)=>{const answers=[0,i<2?1:0,i<1?2:3];const score=quizQuestions.reduce((n,q,k)=>n+(answers[k]===q.answer?q.points:0),0);return{quizId:quiz._id,studentId:s._id,institutionId:institution._id,cohortId:cohort._id,startedAt:new Date(Date.now()-3600000),submittedAt:new Date(Date.now()-3400000),answers,score,total:4};}));
await Assignment.create({institutionId:institution._id,cohortId:cohort._id,moduleId:modules[0]._id,title:"Mini project: frequency counter",deadline:new Date(now+9*86400000),instructions:"Build something small with a hash map, then explain a choice you made.",problems:[{title:"Share your project",difficulty:"MEDIUM",points:20,kind:"LINK"},{title:"Why a hash map and not an array?",difficulty:"EASY",points:10,kind:"TEXT"}]});
// Demo data for the learning and behaviour features.
{
  const { Activity, HintUse, Mistake, MockRound, Post, Pulse, Revision } = await import("../src/lib/models");
  const { weekIndex } = await import("../src/lib/engage");
  const day=86400000, base={institutionId:institution._id,cohortId:cohort._id};
  await Promise.all([Activity,HintUse,Mistake,MockRound,Pulse,Revision].map(m=>m.deleteMany({institutionId:{$nin:[institution._id]}}).catch(()=>undefined)));
  // Pattern tags and hints on the main assignment.
  assignment.problems[0].set({tags:["hashing","arrays"],hints:["What would you need to look up quickly for each number?","A hash map can remember the numbers you have already seen.","Store each value with its index; for each number, look for target minus it."]});
  assignment.problems[1].set({tags:["hashing","strings"],hints:["Two anagrams share something once you rearrange them."]});
  await assignment.save();
  warmup.problems[0].set({tags:["prefix sums","arrays"]}); warmup.problems[1].set({tags:["hashing"]}); await warmup.save();
  const [kavya,second,third]=students;
  await HintUse.create({institutionId:institution._id,studentId:second._id,assignmentId:assignment._id,problemId:assignment.problems[0]._id,count:2});
  // Kavya has one problem due for revision now and one coming up.
  await Revision.create([
    {...base,studentId:kavya._id,assignmentId:assignment._id,problemId:assignment.problems[0]._id,title:assignment.problems[0].title,url:assignment.problems[0].url,stage:0,dueAt:new Date(now-day),history:[]},
    {...base,studentId:kavya._id,assignmentId:warmup._id,problemId:warmup.problems[0]._id,title:warmup.problems[0].title,url:warmup.problems[0].url,stage:1,dueAt:new Date(now+4*day),history:[{at:new Date(now-3*day),remembered:true}]},
  ]);
  await Mistake.create([
    {...base,studentId:kavya._id,problemTitle:"Group Anagrams",category:"Missed an edge case",note:"Did not handle the empty string"},
    {...base,studentId:kavya._id,problemTitle:"Majority Element",category:"Missed an edge case",note:"Single-element array"},
    {...base,studentId:kavya._id,problemTitle:"Two Sum",category:"Too slow (complexity)",note:"Started with the nested loop"},
  ]);
  const asked=await Post.create({...base,targetType:"ASSIGNMENT",targetId:assignment._id,authorId:second._id,body:"For Group Anagrams, is sorting each word fast enough or should I count letters?"});
  await Post.create({...base,targetType:"ASSIGNMENT",targetId:assignment._id,authorId:kavya._id,body:"Can Two Sum return the same index twice if the number is half the target?"});
  await Post.create({...base,targetType:"ASSIGNMENT",targetId:warmup._id,authorId:third._id,body:"Is the running sum allowed to modify the input array?",resolvedAt:new Date(now-2*day)});
  void asked;
  const week=weekIndex(now);
  await Pulse.create([
    {...base,studentId:second._id,week,difficulty:4,confidence:2,note:"Sliding window still confuses me"},
    {...base,studentId:third._id,week,difficulty:3,confidence:4},
    {...base,studentId:kavya._id,week:week-1,difficulty:3,confidence:4},
    {...base,studentId:second._id,week:week-1,difficulty:3,confidence:3},
  ]);
  await MockRound.create({...base,createdBy:instructor._id,title:"Arrays and hashing mock",dueAt:new Date(now+6*day),notes:"30 minutes each way. Pick one medium problem from this module.",pairs:[{a:kavya._id,b:second._id,...(third?{c:third._id}:{})}],feedback:[{from:second._id,to:kavya._id,problemSolving:4,communication:3,code:4,comment:"Got to the hash map quickly. Say your plan out loud before you start typing.",at:new Date(now-day)}]});
  await Activity.create([
    {...base,userId:kavya._id,type:"LOGIN",at:new Date(now-2*day)},
    {...base,userId:kavya._id,type:"MODULE_VIEW",label:modules[0].name,link:`/curriculum/${modules[0]._id}`,refId:String(modules[0]._id),at:new Date(now-2*day+60000)},
    {...base,userId:second._id,type:"MODULE_VIEW",label:modules[0].name,link:`/curriculum/${modules[0]._id}`,refId:String(modules[0]._id),at:new Date(now-5*day)},
    {...base,userId:second._id,type:"LOGIN",at:new Date(now-5*day-60000)},
  ]);
}
// A second cohort so admins have something to compare, a discussion thread and a pending absence request.
const autumn=await Cohort.create({name:"DSA Autumn 2027",code:"DSA27B",institutionId:institution._id,startDate:new Date("2027-08-02"),endDate:new Date("2027-12-17"),status:"UPCOMING",instructorIds:[instructor._id]});
await User.create([{name:"Ishaan Gupta",email:"ishaan@cohortly.dev",passwordHash,role:"STUDENT",institutionId:institution._id,cohortId:autumn._id,status:"ACTIVE",enrollmentDate:new Date(Date.now()-30*86400000)},{name:"Nisha Verma",email:"nisha@cohortly.dev",passwordHash,role:"STUDENT",institutionId:institution._id,cohortId:autumn._id,status:"ACTIVE",enrollmentDate:new Date(Date.now()-30*86400000)}]);
const question=await Post.create({institutionId:institution._id,cohortId:cohort._id,targetType:"ASSIGNMENT",targetId:assignment._id,authorId:students[1]._id,body:"For Group Anagrams, is sorting each word acceptable or should we count letters?"});
await Post.create({institutionId:institution._id,cohortId:cohort._id,targetType:"ASSIGNMENT",targetId:assignment._id,parentId:question._id,authorId:instructor._id,body:"Both pass. Sorting is O(k log k) per word; counting letters gets it to O(k). Try both and compare."});
const nextSession=await Session.findOne({institutionId:institution._id,title:"Hash maps as a design tool"});
const practice=await Practice.insertMany([["Valid Parentheses","valid-parentheses","EASY"],["Best Time to Buy and Sell Stock","best-time-to-buy-and-sell-stock","EASY"],["Maximum Subarray","maximum-subarray","MEDIUM"],["Merge Two Sorted Lists","merge-two-sorted-lists","EASY"],["Climbing Stairs","climbing-stairs","EASY"],["Product of Array Except Self","product-of-array-except-self","MEDIUM"],["Binary Search","binary-search","EASY"]].map(([title,slug,difficulty],i)=>({institutionId:institution._id,title,url:`https://leetcode.com/problems/${slug}/`,difficulty,createdBy:instructor._id,createdAt:new Date(Date.now()-(10-i)*60000)})));
const { pickDaily, dayKey } = await import("../src/lib/fun");
await DailySolve.create({institutionId:institution._id,cohortId:cohort._id,studentId:students[1]._id,day:dayKey(),practiceId:pickDaily(practice,String(cohort._id))!._id});
await Absence.create({institutionId:institution._id,cohortId:cohort._id,sessionId:nextSession._id,studentId:students[2]._id,reason:"Medical appointment that morning."});
console.log("Seed complete. Sign in with admin@cohortly.dev / Cohortly@123");process.exit(0)}
seed().catch(e=>{console.error(e);process.exit(1)});
