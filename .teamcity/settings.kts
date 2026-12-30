import jetbrains.buildServer.configs.kotlin.*
import jetbrains.buildServer.configs.kotlin.buildSteps.script
import jetbrains.buildServer.configs.kotlin.triggers.schedule

/*
 * Optional: scheduled lab experiments on a self-hosted TeamCity server.
 *
 * BunnyTS does not need this to build, test, or release. Pull requests are
 * checked by GitHub Actions (.github/workflows). This file only describes a
 * nightly job that runs the experiments in tools/lab on a dedicated machine
 * and keeps their records as build artifacts. The parent project, the VCS
 * root, and the agent pool are created on the server side; no secret lives
 * here.
 */
version = "2026.2"

project {
    description = "BunnyTS lab: scheduled experiments (docs/experiments)"

    buildType(NightlyLab)
}

object NightlyLab : BuildType({
    name = "Nightly lab"
    description = "Runs the lab experiments and stores their records"

    // Records go to LAB_OUT so a run never rewrites the committed ones.
    artifactRules = "lab-results => lab-results"

    params {
        param("env.LAB_OUT", "lab-results")
    }

    vcs {
        root(AbsoluteId("BunnyTS_GitHub"))
        cleanCheckout = true
    }

    steps {
        script {
            name = "Install"
            scriptContent = "bun install --frozen-lockfile"
        }
        script {
            name = "Lab statistics tests"
            scriptContent = "bun test packages/cli/src/__tests__/stats.test.ts"
        }
        script {
            name = "EXP-0001"
            scriptContent = "bun run tools/lab/exp-0001-security-overhead.ts"
        }
    }

    triggers {
        schedule {
            schedulingPolicy = daily {
                hour = 3
                minute = 30
            }
            branchFilter = "+:<default>"
            triggerBuild = always()
            withPendingChangesOnly = false
        }
    }

    failureConditions {
        executionTimeoutMin = 30
    }
})
