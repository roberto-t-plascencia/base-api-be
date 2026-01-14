import express from "express";

console.log("🚀 Testing route loading systematically...\n");

const testRouteLoading = async (routePath, routeName) => {
    try {
        console.log(`🔍 Testing: ${routeName}`);
        const module = await import(routePath);
        
        if (!module.default) {
            console.log(`   ⚠️  ${routeName} - No default export`);
            return { success: false, error: "No default export" };
        }
        
        // Create a test router and try to use the route
        const testApp = express();
        testApp.use("/test", module.default);
        
        console.log(`   ✅ ${routeName} - LOADED SUCCESSFULLY`);
        return { success: true };
        
    } catch (error) {
        console.log(`   ❌ ${routeName} - FAILED: ${error.message}`);
        
        if (error.message.includes("path-to-regexp")) {
            console.log("      🎯 THIS IS THE PROBLEMATIC ROUTE!");
            console.log("      💡 The issue is in one of the route definitions in this file");
            return { success: false, error: error.message, problematic: true };
        }
        
        return { success: false, error: error.message };
    }
};

const routes = [
    "./routes/homeRoutes.js",
    "./routes/portfolioRoutes.js", 
    "./routes/profileRoutes.js",
    "./routes/sendbirdRoutes.js",
    "./routes/issuerRoutes.js", 
    "./routes/allocatorRoutes.js",
    "./v1/routes/auth.js"
];

(async () => {
    let problematicRoute = null;
    
    for (const routePath of routes) {
        const routeName = routePath.split("/").pop();
        const result = await testRouteLoading(routePath, routeName);
        
        if (result.problematic) {
            problematicRoute = routePath;
            break;
        }
    }
    
    if (problematicRoute) {
        console.log(`\n🎯 FOUND: ${problematicRoute} is causing the path-to-regexp error`);
        console.log("💡 Now let's examine this file more closely...");
    } else {
        console.log("\n❓ No single route caused the error. The issue might be in route combinations.");
    }
})();
