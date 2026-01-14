console.log("🔍 Checking for problematic routes in all route files...");

import fs from "fs";
import path from "path";

const routesToCheck = [
    "v1/routes/auth.js",
    "routes/issuerRoutes.js", 
    "routes/allocatorRoutes.js",
    "routes/portfolioRoutes.js",
    "routes/profileRoutes.js",
    "routes/homeRoutes.js",
    "routes/sendbirdRoutes.js"
];

let foundProblems = false;

routesToCheck.forEach(file => {
    if (fs.existsSync(file)) {
        console.log(`\n📁 Checking ${file}:`);
        const content = fs.readFileSync(file, "utf8");
        
        const lines = content.split("\n");
        lines.forEach((line, index) => {
            const lineNumber = index + 1;
            
            // Check for routes with incomplete parameters (/: without name)
            if (line.includes("router.") && line.match(/\/:\s*['"`]\)/)) {
                console.log(`   🚨 Line ${lineNumber}: INCOMPLETE PARAMETER - ${line.trim()}`);
                foundProblems = true;
            }
            
            // Check for empty route strings
            if (line.includes("router.") && line.match(/router\.\w+\(\s*['"`]\s*['"`]\)/)) {
                console.log(`   🚨 Line ${lineNumber}: EMPTY ROUTE - ${line.trim()}`);
                foundProblems = true;
            }
            
            // Check for routes ending with just colon
            if (line.includes("router.") && line.match(/['"`]\/(:)\s*['"`]\)/)) {
                console.log(`   🚨 Line ${lineNumber}: MISSING PARAMETER NAME - ${line.trim()}`);
                foundProblems = true;
            }
            
            // Check for malformed URLs in routes
            if (line.includes("router.") && line.includes("http")) {
                console.log(`   ⚠️ Line ${lineNumber}: URL IN ROUTE (might be problematic) - ${line.trim()}`);
            }
        });
        
        if (!foundProblems) {
            console.log("   ✅ No obvious route syntax issues found");
        }
    } else {
        console.log(`   ⚠️ ${file} not found`);
    }
});

if (foundProblems) {
    console.log("\n🎯 Found problematic routes! These need to be fixed.");
} else {
    console.log("\n✅ No obvious route syntax issues found. The problem might be more subtle.");
}
