/**
 * Ready-made problem sheets an instructor can add with one click.
 * The lists are the well-known public "Blind 75" and "NeetCode 150" question lists, grouped by topic.
 * Every Blind 75 problem is also on NeetCode 150, so one table holds both.
 * "DSA Patterns" is a longer list designed by Priyanshu Chouhan, grouped by data structure and technique; its problems live in sheet-presets-patterns.ts.
 */
import { PATTERN_TOPICS } from "./sheet-presets-patterns";

type Level = "EASY" | "MEDIUM" | "HARD";
export type PresetKey = "blind75" | "neetcode150" | "dsaPatterns";
export type PresetProblem = { title: string; url: string; difficulty: Level; topic: string };

export const PRESETS: Record<PresetKey, { title: string; tag: string; description: string }> = {
  blind75: { title: "Blind 75", tag: "Interview prep", description: "The 75 most asked interview problems, grouped by topic. A good first pass before placements." },
  neetcode150: { title: "NeetCode 150", tag: "Interview prep", description: "Blind 75 plus 75 more problems, grouped by topic, for fuller coverage of every pattern." },
  dsaPatterns: { title: "DSA Patterns", tag: "Pattern practice", description: "A long practice list grouped by data structure and technique, from two pointers to segment trees. Work through it one pattern at a time. Designed by Priyanshu Chouhan." },
};
export const PRESET_KEYS = Object.keys(PRESETS) as PresetKey[];

// A few problems need a paid LeetCode account, so they point to the same problem on a free site.
const FREE: Record<string, string> = {
  "encode-and-decode-strings": "https://www.geeksforgeeks.org/problems/encode-and-decode-strings/1",
  "walls-and-gates": "https://neetcode.io/problems/islands-and-treasure",
  "number-of-connected-components-in-an-undirected-graph": "https://www.geeksforgeeks.org/problems/number-of-provinces/1",
  "graph-valid-tree": "https://www.geeksforgeeks.org/problems/is-it-a-tree/1",
  "alien-dictionary": "https://www.geeksforgeeks.org/problems/alien-dictionary/1",
  "meeting-rooms": "https://www.geeksforgeeks.org/problems/attend-all-meetings/1",
  "meeting-rooms-ii": "https://www.geeksforgeeks.org/problems/attend-all-meetings-ii/1",
};

// One problem per line: title | LeetCode slug | E, M or H | "b" when it is also on Blind 75.
const TOPICS: [string, string][] = [
  ["Arrays and Hashing", `
Contains Duplicate|contains-duplicate|E|b
Valid Anagram|valid-anagram|E|b
Two Sum|two-sum|E|b
Group Anagrams|group-anagrams|M|b
Top K Frequent Elements|top-k-frequent-elements|M|b
Encode and Decode Strings|encode-and-decode-strings|M|b
Product of Array Except Self|product-of-array-except-self|M|b
Valid Sudoku|valid-sudoku|M
Longest Consecutive Sequence|longest-consecutive-sequence|M|b`],
  ["Two Pointers", `
Valid Palindrome|valid-palindrome|E|b
Two Sum II - Input Array Is Sorted|two-sum-ii-input-array-is-sorted|M
3Sum|3sum|M|b
Container With Most Water|container-with-most-water|M|b
Trapping Rain Water|trapping-rain-water|H`],
  ["Sliding Window", `
Best Time to Buy and Sell Stock|best-time-to-buy-and-sell-stock|E|b
Longest Substring Without Repeating Characters|longest-substring-without-repeating-characters|M|b
Longest Repeating Character Replacement|longest-repeating-character-replacement|M|b
Permutation in String|permutation-in-string|M
Minimum Window Substring|minimum-window-substring|H|b
Sliding Window Maximum|sliding-window-maximum|H`],
  ["Stack", `
Valid Parentheses|valid-parentheses|E|b
Min Stack|min-stack|M
Evaluate Reverse Polish Notation|evaluate-reverse-polish-notation|M
Generate Parentheses|generate-parentheses|M
Daily Temperatures|daily-temperatures|M
Car Fleet|car-fleet|M
Largest Rectangle in Histogram|largest-rectangle-in-histogram|H`],
  ["Binary Search", `
Binary Search|binary-search|E
Search a 2D Matrix|search-a-2d-matrix|M
Koko Eating Bananas|koko-eating-bananas|M
Find Minimum in Rotated Sorted Array|find-minimum-in-rotated-sorted-array|M|b
Search in Rotated Sorted Array|search-in-rotated-sorted-array|M|b
Time Based Key-Value Store|time-based-key-value-store|M
Median of Two Sorted Arrays|median-of-two-sorted-arrays|H`],
  ["Linked List", `
Reverse Linked List|reverse-linked-list|E|b
Merge Two Sorted Lists|merge-two-sorted-lists|E|b
Linked List Cycle|linked-list-cycle|E|b
Reorder List|reorder-list|M|b
Remove Nth Node From End of List|remove-nth-node-from-end-of-list|M|b
Copy List with Random Pointer|copy-list-with-random-pointer|M
Add Two Numbers|add-two-numbers|M
Find the Duplicate Number|find-the-duplicate-number|M
LRU Cache|lru-cache|M
Merge k Sorted Lists|merge-k-sorted-lists|H|b
Reverse Nodes in k-Group|reverse-nodes-in-k-group|H`],
  ["Trees", `
Invert Binary Tree|invert-binary-tree|E|b
Maximum Depth of Binary Tree|maximum-depth-of-binary-tree|E|b
Diameter of Binary Tree|diameter-of-binary-tree|E
Balanced Binary Tree|balanced-binary-tree|E
Same Tree|same-tree|E|b
Subtree of Another Tree|subtree-of-another-tree|E|b
Lowest Common Ancestor of a Binary Search Tree|lowest-common-ancestor-of-a-binary-search-tree|M|b
Binary Tree Level Order Traversal|binary-tree-level-order-traversal|M|b
Binary Tree Right Side View|binary-tree-right-side-view|M
Count Good Nodes in Binary Tree|count-good-nodes-in-binary-tree|M
Validate Binary Search Tree|validate-binary-search-tree|M|b
Kth Smallest Element in a BST|kth-smallest-element-in-a-bst|M|b
Construct Binary Tree from Preorder and Inorder Traversal|construct-binary-tree-from-preorder-and-inorder-traversal|M|b
Binary Tree Maximum Path Sum|binary-tree-maximum-path-sum|H|b
Serialize and Deserialize Binary Tree|serialize-and-deserialize-binary-tree|H|b`],
  ["Tries", `
Implement Trie (Prefix Tree)|implement-trie-prefix-tree|M|b
Design Add and Search Words Data Structure|design-add-and-search-words-data-structure|M|b
Word Search II|word-search-ii|H|b`],
  ["Heap and Priority Queue", `
Kth Largest Element in a Stream|kth-largest-element-in-a-stream|E
Last Stone Weight|last-stone-weight|E
K Closest Points to Origin|k-closest-points-to-origin|M
Kth Largest Element in an Array|kth-largest-element-in-an-array|M
Task Scheduler|task-scheduler|M
Design Twitter|design-twitter|M
Find Median from Data Stream|find-median-from-data-stream|H|b`],
  ["Backtracking", `
Subsets|subsets|M
Combination Sum|combination-sum|M|b
Permutations|permutations|M
Subsets II|subsets-ii|M
Combination Sum II|combination-sum-ii|M
Word Search|word-search|M|b
Palindrome Partitioning|palindrome-partitioning|M
Letter Combinations of a Phone Number|letter-combinations-of-a-phone-number|M
N-Queens|n-queens|H`],
  ["Graphs", `
Number of Islands|number-of-islands|M|b
Clone Graph|clone-graph|M|b
Max Area of Island|max-area-of-island|M
Pacific Atlantic Water Flow|pacific-atlantic-water-flow|M|b
Surrounded Regions|surrounded-regions|M
Rotting Oranges|rotting-oranges|M
Walls and Gates|walls-and-gates|M
Course Schedule|course-schedule|M|b
Course Schedule II|course-schedule-ii|M
Redundant Connection|redundant-connection|M
Number of Connected Components in an Undirected Graph|number-of-connected-components-in-an-undirected-graph|M|b
Graph Valid Tree|graph-valid-tree|M|b
Word Ladder|word-ladder|H`],
  ["Advanced Graphs", `
Reconstruct Itinerary|reconstruct-itinerary|H
Min Cost to Connect All Points|min-cost-to-connect-all-points|M
Network Delay Time|network-delay-time|M
Swim in Rising Water|swim-in-rising-water|H
Alien Dictionary|alien-dictionary|H|b
Cheapest Flights Within K Stops|cheapest-flights-within-k-stops|M`],
  ["1-D Dynamic Programming", `
Climbing Stairs|climbing-stairs|E|b
Min Cost Climbing Stairs|min-cost-climbing-stairs|E
House Robber|house-robber|M|b
House Robber II|house-robber-ii|M|b
Longest Palindromic Substring|longest-palindromic-substring|M|b
Palindromic Substrings|palindromic-substrings|M|b
Decode Ways|decode-ways|M|b
Coin Change|coin-change|M|b
Maximum Product Subarray|maximum-product-subarray|M|b
Word Break|word-break|M|b
Longest Increasing Subsequence|longest-increasing-subsequence|M|b
Partition Equal Subset Sum|partition-equal-subset-sum|M`],
  ["2-D Dynamic Programming", `
Unique Paths|unique-paths|M|b
Longest Common Subsequence|longest-common-subsequence|M|b
Best Time to Buy and Sell Stock with Cooldown|best-time-to-buy-and-sell-stock-with-cooldown|M
Coin Change II|coin-change-ii|M
Target Sum|target-sum|M
Interleaving String|interleaving-string|M
Longest Increasing Path in a Matrix|longest-increasing-path-in-a-matrix|H
Distinct Subsequences|distinct-subsequences|H
Edit Distance|edit-distance|M
Burst Balloons|burst-balloons|H
Regular Expression Matching|regular-expression-matching|H`],
  ["Greedy", `
Maximum Subarray|maximum-subarray|M|b
Jump Game|jump-game|M|b
Jump Game II|jump-game-ii|M
Gas Station|gas-station|M
Hand of Straights|hand-of-straights|M
Merge Triplets to Form Target Triplet|merge-triplets-to-form-target-triplet|M
Partition Labels|partition-labels|M
Valid Parenthesis String|valid-parenthesis-string|M`],
  ["Intervals", `
Insert Interval|insert-interval|M|b
Merge Intervals|merge-intervals|M|b
Non-overlapping Intervals|non-overlapping-intervals|M|b
Meeting Rooms|meeting-rooms|E|b
Meeting Rooms II|meeting-rooms-ii|M|b
Minimum Interval to Include Each Query|minimum-interval-to-include-each-query|H`],
  ["Math and Geometry", `
Rotate Image|rotate-image|M|b
Spiral Matrix|spiral-matrix|M|b
Set Matrix Zeroes|set-matrix-zeroes|M|b
Happy Number|happy-number|E
Plus One|plus-one|E
Pow(x, n)|powx-n|M
Multiply Strings|multiply-strings|M
Detect Squares|detect-squares|M`],
  ["Bit Manipulation", `
Single Number|single-number|E
Number of 1 Bits|number-of-1-bits|E|b
Counting Bits|counting-bits|E|b
Reverse Bits|reverse-bits|E|b
Missing Number|missing-number|E|b
Sum of Two Integers|sum-of-two-integers|M|b
Reverse Integer|reverse-integer|M`],
];

const LEVEL: Record<string, Level> = { E: "EASY", M: "MEDIUM", H: "HARD" };

/** The problems of a ready-made sheet, in topic order. */
export function presetProblems(key: PresetKey): PresetProblem[] {
  const topics = key === "dsaPatterns" ? PATTERN_TOPICS : TOPICS;
  return topics.flatMap(([topic, lines]) => lines.trim().split("\n").map(line => line.split("|")).filter(p => key !== "blind75" || p[3] === "b")
    .map(([title, slug, level]) => ({ title, url: FREE[slug] ?? `https://leetcode.com/problems/${slug}/`, difficulty: LEVEL[level], topic })));
}
