// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

package co.uk.diyaccounting.spreadsheets.stacks;

import static co.uk.diyaccounting.spreadsheets.utils.Kind.infof;
import static co.uk.diyaccounting.spreadsheets.utils.KindCdk.cfnOutput;
import static co.uk.diyaccounting.spreadsheets.utils.KindCdk.ensureLogGroupWithDependency;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.immutables.value.Value;
import software.amazon.awscdk.ArnComponents;
import software.amazon.awscdk.AssetHashType;
import software.amazon.awscdk.Duration;
import software.amazon.awscdk.Environment;
import software.amazon.awscdk.Expiration;
import software.amazon.awscdk.RemovalPolicy;
import software.amazon.awscdk.Size;
import software.amazon.awscdk.Stack;
import software.amazon.awscdk.StackProps;
import software.amazon.awscdk.Tags;
import software.amazon.awscdk.services.certificatemanager.Certificate;
import software.amazon.awscdk.services.cloudfront.AllowedMethods;
import software.amazon.awscdk.services.cloudfront.BehaviorOptions;
import software.amazon.awscdk.services.cloudfront.Distribution;
import software.amazon.awscdk.services.cloudfront.Function;
import software.amazon.awscdk.services.cloudfront.FunctionAssociation;
import software.amazon.awscdk.services.cloudfront.FunctionCode;
import software.amazon.awscdk.services.cloudfront.FunctionEventType;
import software.amazon.awscdk.services.cloudfront.FunctionRuntime;
import software.amazon.awscdk.services.cloudfront.HeadersFrameOption;
import software.amazon.awscdk.services.cloudfront.HeadersReferrerPolicy;
import software.amazon.awscdk.services.cloudfront.IOrigin;
import software.amazon.awscdk.services.cloudfront.OriginRequestPolicy;
import software.amazon.awscdk.services.cloudfront.ResponseCustomHeader;
import software.amazon.awscdk.services.cloudfront.ResponseCustomHeadersBehavior;
import software.amazon.awscdk.services.cloudfront.ResponseHeadersContentSecurityPolicy;
import software.amazon.awscdk.services.cloudfront.ResponseHeadersContentTypeOptions;
import software.amazon.awscdk.services.cloudfront.ResponseHeadersCorsBehavior;
import software.amazon.awscdk.services.cloudfront.ResponseHeadersFrameOptions;
import software.amazon.awscdk.services.cloudfront.ResponseHeadersPolicy;
import software.amazon.awscdk.services.cloudfront.ResponseHeadersReferrerPolicy;
import software.amazon.awscdk.services.cloudfront.ResponseHeadersStrictTransportSecurity;
import software.amazon.awscdk.services.cloudfront.ResponseHeadersXSSProtection;
import software.amazon.awscdk.services.cloudfront.ResponseSecurityHeadersBehavior;
import software.amazon.awscdk.services.cloudfront.S3OriginAccessControl;
import software.amazon.awscdk.services.cloudfront.SSLMethod;
import software.amazon.awscdk.services.cloudfront.Signing;
import software.amazon.awscdk.services.cloudfront.ViewerProtocolPolicy;
import software.amazon.awscdk.services.cloudfront.origins.S3BucketOrigin;
import software.amazon.awscdk.services.cloudfront.origins.S3BucketOriginWithOACProps;
import software.amazon.awscdk.services.cognito.CfnIdentityPool;
import software.amazon.awscdk.services.cognito.CfnIdentityPoolRoleAttachment;
import software.amazon.awscdk.services.iam.ArnPrincipal;
import software.amazon.awscdk.services.iam.FederatedPrincipal;
import software.amazon.awscdk.services.iam.IPrincipal;
import software.amazon.awscdk.services.iam.PolicyStatement;
import software.amazon.awscdk.services.iam.Role;
import software.amazon.awscdk.services.iam.ServicePrincipal;
import software.amazon.awscdk.services.logs.CfnDelivery;
import software.amazon.awscdk.services.logs.CfnDeliveryDestination;
import software.amazon.awscdk.services.logs.CfnDeliveryDestinationProps;
import software.amazon.awscdk.services.logs.CfnDeliveryProps;
import software.amazon.awscdk.services.logs.CfnDeliverySource;
import software.amazon.awscdk.services.logs.CfnDeliverySourceProps;
import software.amazon.awscdk.services.logs.ILogGroup;
import software.amazon.awscdk.services.oam.CfnLink;
import software.amazon.awscdk.services.rum.CfnAppMonitor;
import software.amazon.awscdk.services.s3.BlockPublicAccess;
import software.amazon.awscdk.services.s3.Bucket;
import software.amazon.awscdk.services.s3.BucketEncryption;
import software.amazon.awscdk.services.s3.assets.AssetOptions;
import software.amazon.awscdk.services.s3.deployment.BucketDeployment;
import software.amazon.awscdk.services.s3.deployment.Source;
import software.constructs.Construct;

/**
 * SpreadsheetsStack: S3 + CloudFront for the spreadsheets.diyaccounting.co.uk static site.
 * <p>
 * Modelled on GatewayStack with the same pattern:
 * - No Route53 records (those live in root account, managed by root.diyaccounting.co.uk repo)
 * - No Lambda function URL integration
 * - Simple CSP for static site with PayPal Donate SDK
 * - Cert referenced by ARN, not created by CDK (cross-account zone problem)
 * - Optional CloudFront Function for URL redirects (generated from redirects.toml)
 */
public class SpreadsheetsStack extends Stack {

    public static final String PROTECTED_RESOURCE_METADATA_KEY = ".well-known/oauth-protected-resource";
    private static final String CONSOLE_CAPTURE_ROLE_NAME = "spreadsheets-console-capture-read";
    private static final String CONSOLE_CAPTURE_CALLER_ACCOUNT_ROOT_ARN = "arn:aws:iam::972912397388:root";
    private static final String CONSOLE_CAPTURE_CALLER_ROLE_ARN =
            "arn:aws:iam::972912397388:role/prod-env-console-capture";
    private static final String CONSOLE_CAPTURE_EXTERNAL_ID = "submit-console-capture";
    private static final String DOWNLOADS_LOG_READ_ROLE_NAME = "spreadsheets-downloads-log-read";
    private static final String DOWNLOADS_LOG_REGION = "us-east-1";
    // The Submit Lambda in each Submit account that pulls the zip downloads from the access logs.
    private static final List<String> DOWNLOADS_PULL_ROLE_ARNS = List.of(
            "arn:aws:iam::972912397388:role/prod-env-spreadsheets-downloads-pull",
            "arn:aws:iam::367191799875:role/ci-env-spreadsheets-downloads-pull");

    public final Bucket originBucket;
    public final Distribution distribution;
    public final BucketDeployment webDeployment;

    @Value.Immutable
    public interface SpreadsheetsStackProps extends StackProps {
        @Override
        Environment getEnv();

        @Override
        @Value.Default
        default Boolean getCrossRegionReferences() {
            return false;
        }

        String envName();

        String certificateArn();

        String docRootPath();

        /** Domain names for the CloudFront distribution (e.g. ci-spreadsheets.diyaccounting.co.uk) */
        List<String> domainNames();

        /** ARN of Submit's us-east-1 CloudWatch OAM sink; blank skips the cross-account metrics link. */
        @Value.Default
        default String metricsSinkArn() {
            return "";
        }

        static ImmutableSpreadsheetsStackProps.Builder builder() {
            return ImmutableSpreadsheetsStackProps.builder();
        }
    }

    /**
     * Loads the security header values from the classpath resource shared with
     * web/browser-tests/serve.js, so the CloudFront response headers policy and the
     * browser test server always send the same headers.
     */
    private ResponseHeadersPolicy headersPolicy(
            String id,
            String name,
            String comment,
            JsonNode securityHeaders,
            List<ResponseCustomHeader> customHeaders) {
        return ResponseHeadersPolicy.Builder.create(this, id)
                .responseHeadersPolicyName(name)
                .comment(comment)
                .corsBehavior(ResponseHeadersCorsBehavior.builder()
                        .accessControlAllowCredentials(false)
                        .accessControlAllowHeaders(List.of("*"))
                        .accessControlAllowMethods(List.of("GET", "HEAD", "OPTIONS"))
                        .accessControlAllowOrigins(List.of("*"))
                        .accessControlExposeHeaders(List.of())
                        .accessControlMaxAge(Duration.seconds(600))
                        .originOverride(true)
                        .build())
                .securityHeadersBehavior(ResponseSecurityHeadersBehavior.builder()
                        .contentSecurityPolicy(ResponseHeadersContentSecurityPolicy.builder()
                                .contentSecurityPolicy(securityHeaders
                                        .get("contentSecurityPolicy")
                                        .asText())
                                .override(true)
                                .build())
                        .strictTransportSecurity(ResponseHeadersStrictTransportSecurity.builder()
                                .accessControlMaxAge(Duration.seconds(securityHeaders
                                        .get("strictTransportSecurityMaxAgeSeconds")
                                        .asLong()))
                                .includeSubdomains(securityHeaders
                                        .get("strictTransportSecurityIncludeSubdomains")
                                        .asBoolean())
                                .override(true)
                                .build())
                        .contentTypeOptions(ResponseHeadersContentTypeOptions.builder()
                                .override(true)
                                .build())
                        .frameOptions(ResponseHeadersFrameOptions.builder()
                                .frameOption(HeadersFrameOption.valueOf(
                                        securityHeaders.get("frameOption").asText()))
                                .override(true)
                                .build())
                        .referrerPolicy(ResponseHeadersReferrerPolicy.builder()
                                .referrerPolicy(HeadersReferrerPolicy.valueOf(securityHeaders
                                        .get("referrerPolicy")
                                        .asText()
                                        .toUpperCase(java.util.Locale.ROOT)
                                        .replace('-', '_')))
                                .override(true)
                                .build())
                        .xssProtection(ResponseHeadersXSSProtection.builder()
                                .protection(securityHeaders.get("xssProtection").asBoolean())
                                .modeBlock(securityHeaders
                                        .get("xssProtectionModeBlock")
                                        .asBoolean())
                                .override(true)
                                .build())
                        .build())
                .customHeadersBehavior(ResponseCustomHeadersBehavior.builder()
                        .customHeaders(customHeaders)
                        .build())
                .build();
    }

    private static JsonNode loadSecurityHeaders() {
        try (InputStream stream = SpreadsheetsStack.class.getResourceAsStream("/security-headers.json")) {
            if (stream == null) {
                throw new IllegalStateException("security-headers.json not found on the classpath");
            }
            return new ObjectMapper().readTree(stream);
        } catch (IOException e) {
            throw new IllegalStateException("Failed to read security-headers.json", e);
        }
    }

    public SpreadsheetsStack(final Construct scope, final String id, final SpreadsheetsStackProps props) {
        super(scope, id, StackProps.builder().env(props.getEnv()).build());

        String resourcePrefix = props.envName() + "-spreadsheets";

        // Apply cost allocation tags
        Tags.of(this).add("Environment", props.envName());
        Tags.of(this).add("Application", "@diy-accounting-uk/spreadsheets.diyaccounting.co.uk/spreadsheets");
        Tags.of(this).add("CostCenter", "@diy-accounting-uk/spreadsheets.diyaccounting.co.uk");
        Tags.of(this).add("Owner", "@diy-accounting-uk/spreadsheets.diyaccounting.co.uk");
        Tags.of(this).add("Project", "@diy-accounting-uk/spreadsheets.diyaccounting.co.uk");
        Tags.of(this).add("Stack", "SpreadsheetsStack");
        Tags.of(this).add("ManagedBy", "aws-cdk");
        Tags.of(this).add("BillingPurpose", "spreadsheets-static-site");
        Tags.of(this).add("ResourceType", "static-site");
        Tags.of(this).add("Criticality", "low");
        Tags.of(this).add("DataClassification", "public");
        Tags.of(this).add("BackupRequired", "false");
        Tags.of(this).add("MonitoringEnabled", "true");

        // TLS certificate from existing ACM (must be in us-east-1 for CloudFront)
        var cert = Certificate.fromCertificateArn(this, resourcePrefix + "-WebCert", props.certificateArn());

        // S3 origin bucket — no explicit bucketName so each account gets a unique name
        // (S3 bucket names are globally unique; hardcoding causes collisions during account migration)
        this.originBucket = Bucket.Builder.create(this, resourcePrefix + "-OriginBucket")
                .versioned(false)
                .blockPublicAccess(BlockPublicAccess.BLOCK_ALL)
                .encryption(BucketEncryption.S3_MANAGED)
                .removalPolicy(RemovalPolicy.DESTROY)
                .autoDeleteObjects(true)
                .build();
        infof("Created origin bucket %s", this.originBucket.getBucketName());

        this.originBucket.addToResourcePolicy(PolicyStatement.Builder.create()
                .sid("AllowCloudFrontReadViaOAC")
                .principals(List.of(new ServicePrincipal("cloudfront.amazonaws.com")))
                .actions(List.of("s3:GetObject"))
                .resources(List.of(this.originBucket.getBucketArn() + "/*"))
                .conditions(Map.of(
                        "StringEquals",
                        Map.of("AWS:SourceAccount", this.getAccount()),
                        "ArnLike",
                        Map.of("AWS:SourceArn", "arn:aws:cloudfront::" + this.getAccount() + ":distribution/*")))
                .build());

        S3OriginAccessControl oac = S3OriginAccessControl.Builder.create(this, resourcePrefix + "-OAC")
                .signing(Signing.SIGV4_ALWAYS)
                .build();
        IOrigin origin = S3BucketOrigin.withOriginAccessControl(
                this.originBucket,
                S3BucketOriginWithOACProps.builder().originAccessControl(oac).build());

        // Security headers: values loaded from security-headers.json so the same
        // header set can be replayed by the browser test server in
        // web/browser-tests/serve.js. The CSP allows PayPal Donate SDK and self.
        JsonNode securityHeaders = loadSecurityHeaders();
        List<ResponseCustomHeader> customHeaders = new ArrayList<>();
        for (Map.Entry<String, JsonNode> field :
                securityHeaders.get("customHeaders").properties()) {
            customHeaders.add(ResponseCustomHeader.builder()
                    .header(field.getKey())
                    .value(field.getValue().asText())
                    .override(true)
                    .build());
        }

        ResponseHeadersPolicy responseHeadersPolicy = headersPolicy(
                resourcePrefix + "-HeadersPolicy",
                resourcePrefix + "-headers",
                "Security headers for spreadsheets static site",
                securityHeaders,
                customHeaders);

        // The .md copy of each article repeats the text of its .html page. The same headers plus
        // X-Robots-Tag: noindex keep the copy served and out of the search index.
        List<ResponseCustomHeader> markdownHeaders = new ArrayList<>(customHeaders);
        markdownHeaders.add(ResponseCustomHeader.builder()
                .header("X-Robots-Tag")
                .value("noindex")
                .override(true)
                .build());
        ResponseHeadersPolicy markdownHeadersPolicy = headersPolicy(
                resourcePrefix + "-MarkdownHeadersPolicy",
                resourcePrefix + "-markdown-headers",
                "Security headers and noindex for the markdown copies of the articles",
                securityHeaders,
                markdownHeaders);

        // CloudFront Function for URL redirects (old www URLs → new sites)
        // Generated by scripts/build-spreadsheets-redirects.cjs from redirects.toml
        var publicDir = Paths.get(props.docRootPath()).toAbsolutePath().normalize();
        var redirectFunctionPath = publicDir.getParent().resolve("redirect-function.js");
        List<FunctionAssociation> functionAssociations = new ArrayList<>();
        if (Files.exists(redirectFunctionPath)) {
            try {
                var code = Files.readString(redirectFunctionPath);
                var redirectFunction = Function.Builder.create(this, resourcePrefix + "-RedirectFunction")
                        .functionName(resourcePrefix + "-redirects")
                        .code(FunctionCode.fromInline(code))
                        .runtime(FunctionRuntime.JS_2_0)
                        .comment("301 redirects for old spreadsheets.diyaccounting.co.uk URLs")
                        .build();
                functionAssociations.add(FunctionAssociation.builder()
                        .function(redirectFunction)
                        .eventType(FunctionEventType.VIEWER_REQUEST)
                        .build());
                infof("Attached redirect CloudFront Function from %s", redirectFunctionPath);
            } catch (Exception e) {
                infof("Warning: could not read redirect function: %s", e.getMessage());
            }
        } else {
            infof("No redirect function found at %s, skipping", redirectFunctionPath);
        }

        BehaviorOptions defaultBehavior = BehaviorOptions.builder()
                .origin(origin)
                .allowedMethods(AllowedMethods.ALLOW_GET_HEAD_OPTIONS)
                .originRequestPolicy(OriginRequestPolicy.CORS_S3_ORIGIN)
                .viewerProtocolPolicy(ViewerProtocolPolicy.REDIRECT_TO_HTTPS)
                .responseHeadersPolicy(responseHeadersPolicy)
                .functionAssociations(functionAssociations)
                .compress(true)
                .build();

        BehaviorOptions markdownBehavior = BehaviorOptions.builder()
                .origin(origin)
                .allowedMethods(AllowedMethods.ALLOW_GET_HEAD_OPTIONS)
                .originRequestPolicy(OriginRequestPolicy.CORS_S3_ORIGIN)
                .viewerProtocolPolicy(ViewerProtocolPolicy.REDIRECT_TO_HTTPS)
                .responseHeadersPolicy(markdownHeadersPolicy)
                .functionAssociations(functionAssociations)
                .compress(true)
                .build();

        // CloudWatch log group for access logs
        String logGroupName = "distribution-" + resourcePrefix + "-logs";
        ILogGroup accessLogGroup = ensureLogGroupWithDependency(this, resourcePrefix + "-AccessLogGroup", logGroupName)
                .logGroup();

        // CloudFront distribution
        this.distribution = Distribution.Builder.create(this, resourcePrefix + "-Distribution")
                .defaultBehavior(defaultBehavior)
                .additionalBehaviors(Map.of("/articles/*.md", markdownBehavior))
                .domainNames(props.domainNames())
                .certificate(cert)
                .defaultRootObject("index.html")
                .enableLogging(false) // legacy S3 logging off
                .enableIpv6(true)
                .sslSupportMethod(SSLMethod.SNI)
                .build();

        // CloudFront access logging to CloudWatch Logs
        String distributionArn = Stack.of(this)
                .formatArn(ArnComponents.builder()
                        .service("cloudfront")
                        .region("")
                        .resource("distribution")
                        .resourceName(this.distribution.getDistributionId())
                        .build());

        String deliverySourceName = resourcePrefix + "-dist-logs-src";
        String deliveryDestName = resourcePrefix + "-logs-dest";

        CfnDeliveryDestination logsDestination = new CfnDeliveryDestination(
                this,
                resourcePrefix + "-LogsDestination",
                CfnDeliveryDestinationProps.builder()
                        .name(deliveryDestName)
                        .destinationResourceArn(accessLogGroup.getLogGroupArn())
                        .outputFormat("json")
                        .build());

        CfnDeliverySource logsSource = new CfnDeliverySource(
                this,
                resourcePrefix + "-LogsSource",
                CfnDeliverySourceProps.builder()
                        .name(deliverySourceName)
                        .logType("ACCESS_LOGS")
                        .resourceArn(distributionArn)
                        .build());

        CfnDelivery logsDelivery = new CfnDelivery(
                this,
                resourcePrefix + "-LogsDelivery",
                CfnDeliveryProps.builder()
                        .deliverySourceName(deliverySourceName)
                        .deliveryDestinationArn(logsDestination.getAttrArn())
                        .build());
        logsDelivery.addResourceDependency(logsSource);

        // Deploy static site files to S3 and invalidate distribution
        infof("Using spreadsheets doc root: %s".formatted(publicDir));
        var webDocRootSource = Source.asset(
                publicDir.toString(),
                AssetOptions.builder().assetHashType(AssetHashType.SOURCE).build());
        // The committed lib/rum-config.js is the local placeholder; the bucket's copy is written
        // by the RUM deployment below and must not be overwritten by a later doc-root sync.
        this.webDeployment = BucketDeployment.Builder.create(this, resourcePrefix + "-DeployWebContent")
                .sources(List.of(webDocRootSource))
                .exclude(List.of("lib/rum-config.js", PROTECTED_RESOURCE_METADATA_KEY))
                .destinationBucket(this.originBucket)
                .distribution(distribution)
                .distributionPaths(List.of(
                        "/index.html",
                        "/download.html",
                        "/donate.html",
                        "/knowledge-base.html",
                        "/all-articles.html",
                        "/references.html",
                        "/sources.html",
                        "/recently-updated.html",
                        "/community.html",
                        "/recently-updated.toml",
                        "/knowledge-base.toml",
                        "/references.toml",
                        "/catalogue.toml",
                        "/spreadsheets.css",
                        "/lib/*",
                        "/.well-known/poppy.json",
                        "/articles/*",
                        "/products/*",
                        "/robots.txt",
                        "/sitemap.xml",
                        "/llms.txt",
                        "/llms-full.txt",
                        "/feed.xml",
                        "/favicon.svg",
                        "/favicon.ico"))
                .retainOnDelete(true)
                .expires(Expiration.after(Duration.minutes(5)))
                .prune(false)
                .memoryLimit(1024)
                .ephemeralStorageSize(Size.gibibytes(2))
                .build();

        // CloudWatch RUM: an app monitor fed by an unauthenticated Cognito identity so the
        // browser can call PutRumEvents directly, and a config file written by its own
        // BucketDeployment so no page in the doc root needs editing.
        CfnIdentityPool rumIdentityPool = CfnIdentityPool.Builder.create(this, resourcePrefix + "-RumIdentityPool")
                .allowUnauthenticatedIdentities(true)
                .build();

        Role rumGuestRole = Role.Builder.create(this, resourcePrefix + "-RumGuestRole")
                .assumedBy(new FederatedPrincipal(
                        "cognito-identity.amazonaws.com",
                        Map.of(
                                "StringEquals", Map.of("cognito-identity.amazonaws.com:aud", rumIdentityPool.getRef()),
                                "ForAnyValue:StringLike",
                                        Map.of("cognito-identity.amazonaws.com:amr", "unauthenticated")),
                        "sts:AssumeRoleWithWebIdentity"))
                .build();
        rumGuestRole.addToPolicy(PolicyStatement.Builder.create()
                .actions(List.of("rum:PutRumEvents"))
                .resources(List.of("*"))
                .build());

        CfnIdentityPoolRoleAttachment.Builder.create(this, resourcePrefix + "-RumIdentityPoolRole")
                .identityPoolId(rumIdentityPool.getRef())
                .roles(Map.of("unauthenticated", rumGuestRole.getRoleArn()))
                .build();

        String rumMonitorName = "prod".equals(props.envName()) ? "spreadsheets-web" : "ci-spreadsheets-web";
        CfnAppMonitor rumMonitor = CfnAppMonitor.Builder.create(this, resourcePrefix + "-RumAppMonitor")
                .name(rumMonitorName)
                .domainList(props.domainNames())
                .appMonitorConfiguration(CfnAppMonitor.AppMonitorConfigurationProperty.builder()
                        .sessionSampleRate(1.0)
                        .allowCookies(true)
                        .enableXRay(true)
                        .guestRoleArn(rumGuestRole.getRoleArn())
                        .identityPoolId(rumIdentityPool.getRef())
                        .telemetries(List.of("performance", "errors", "http"))
                        .build())
                .build();

        // CDK resolves the string tokens (monitor id, pool ref, role ARN) inside Source.data
        // at deploy time, so the written file carries the real values, not placeholders.
        String rumConfigScript = "window.__RUM_CONFIG__ = {\"appMonitorId\":\"" + rumMonitor.getAttrId()
                + "\",\"identityPoolId\":\"" + rumIdentityPool.getRef() + "\",\"guestRoleArn\":\""
                + rumGuestRole.getRoleArn() + "\",\"region\":\"us-east-1\",\"sessionSampleRate\":1};";
        BucketDeployment rumConfigDeployment = BucketDeployment.Builder.create(
                        this, resourcePrefix + "-DeployRumConfig")
                .sources(List.of(Source.data("lib/rum-config.js", rumConfigScript)))
                .destinationBucket(this.originBucket)
                .distribution(distribution)
                .distributionPaths(List.of("/lib/rum-config.js"))
                .retainOnDelete(true)
                .prune(false)
                .memoryLimit(1024)
                .ephemeralStorageSize(Size.gibibytes(2))
                .build();
        rumConfigDeployment.getNode().addDependency(this.webDeployment);

        // The protected resource metadata file has no extension, so the sync in the main
        // deployment would give it a binary content type. It is read from the committed file
        // and published here as JSON.
        String protectedResourceMetadata =
                readProtectedResourceMetadata(publicDir.resolve(PROTECTED_RESOURCE_METADATA_KEY));
        BucketDeployment protectedResourceMetadataDeployment = BucketDeployment.Builder.create(
                        this, resourcePrefix + "-DeployProtectedResourceMetadata")
                .sources(List.of(Source.data(PROTECTED_RESOURCE_METADATA_KEY, protectedResourceMetadata)))
                .contentType("application/json")
                .destinationBucket(this.originBucket)
                .distribution(distribution)
                .distributionPaths(List.of("/" + PROTECTED_RESOURCE_METADATA_KEY))
                .retainOnDelete(true)
                .prune(false)
                .memoryLimit(1024)
                .ephemeralStorageSize(Size.gibibytes(2))
                .build();
        protectedResourceMetadataDeployment.getNode().addDependency(this.webDeployment);

        // Read role for the Submit console-capture Lambda: it renders this account's RUM metric
        // widgets. The role name is fixed and the account holds both the ci and prod stacks, so
        // only the prod stack creates it.
        if ("prod".equals(props.envName())) {
            Role consoleCaptureRole = Role.Builder.create(this, resourcePrefix + "-ConsoleCaptureReadRole")
                    .roleName(CONSOLE_CAPTURE_ROLE_NAME)
                    .assumedBy(new ArnPrincipal(CONSOLE_CAPTURE_CALLER_ACCOUNT_ROOT_ARN)
                            .withConditions(
                                    Map.of("ArnEquals", Map.of("aws:PrincipalArn", CONSOLE_CAPTURE_CALLER_ROLE_ARN))))
                    .externalIds(List.of(CONSOLE_CAPTURE_EXTERNAL_ID))
                    .maxSessionDuration(Duration.hours(1))
                    .build();
            consoleCaptureRole.addToPolicy(PolicyStatement.Builder.create()
                    .actions(List.of("cloudwatch:GetMetricData", "cloudwatch:GetMetricWidgetImage"))
                    .resources(List.of("*"))
                    .build());
            cfnOutput(this, "ConsoleCaptureReadRoleArn", consoleCaptureRole.getRoleArn());
        }

        // Read role for Submit's daily pull of the zip downloads: Logs Insights queries over this
        // prod distribution's access log group, from one Lambda role in each Submit account. The
        // role name is fixed and the log group is prod's, so only the prod stack creates it.
        if ("prod".equals(props.envName())) {
            String downloadsLogGroupArn =
                    "arn:aws:logs:%s:%s:log-group:%s".formatted(DOWNLOADS_LOG_REGION, this.getAccount(), logGroupName);
            Role downloadsLogReadRole = Role.Builder.create(this, resourcePrefix + "-DownloadsLogReadRole")
                    .roleName(DOWNLOADS_LOG_READ_ROLE_NAME)
                    .assumedBy(pullerPrincipal(DOWNLOADS_PULL_ROLE_ARNS.get(0)))
                    .maxSessionDuration(Duration.hours(1))
                    .build();
            for (String pullRoleArn : DOWNLOADS_PULL_ROLE_ARNS.subList(1, DOWNLOADS_PULL_ROLE_ARNS.size())) {
                downloadsLogReadRole
                        .getAssumeRolePolicy()
                        .addStatements(PolicyStatement.Builder.create()
                                .actions(List.of("sts:AssumeRole"))
                                .principals(List.of(pullerPrincipal(pullRoleArn)))
                                .build());
            }
            downloadsLogReadRole.addToPolicy(PolicyStatement.Builder.create()
                    .actions(List.of("logs:StartQuery"))
                    .resources(List.of(downloadsLogGroupArn, downloadsLogGroupArn + ":*"))
                    .build());
            // A query's results and its stop are addressed by the query id StartQuery returns;
            // these two actions take no resource narrower than "*".
            downloadsLogReadRole.addToPolicy(PolicyStatement.Builder.create()
                    .actions(List.of("logs:GetQueryResults", "logs:StopQuery"))
                    .resources(List.of("*"))
                    .conditions(Map.of("StringEquals", Map.of("aws:RequestedRegion", DOWNLOADS_LOG_REGION)))
                    .build());
            cfnOutput(this, "DownloadsLogReadRoleArn", downloadsLogReadRole.getRoleArn());
        }

        // Cross-account metrics link: shares this account's CloudWatch metrics with Submit's
        // us-east-1 monitoring sink, gated on the sink ARN as the redirect function is gated
        // on its file.
        if (!props.metricsSinkArn().isBlank()) {
            CfnLink.Builder.create(this, resourcePrefix + "-MetricsLink")
                    .resourceTypes(List.of("AWS::CloudWatch::Metric"))
                    .labelTemplate("$AccountName")
                    .sinkIdentifier(props.metricsSinkArn())
                    .build();
        } else {
            infof("metricsSinkArn is blank, skipping the cross-account metrics link for %s", props.envName());
        }

        // Outputs
        cfnOutput(this, "DistributionDomainName", this.distribution.getDomainName());
        cfnOutput(this, "DistributionId", this.distribution.getDistributionId());
        cfnOutput(this, "OriginBucketName", this.originBucket.getBucketName());

        infof("SpreadsheetsStack %s created for %s", this.getNode().getId(), String.join(", ", props.domainNames()));
    }

    // The account of a role, trusted only for that role: aws:PrincipalArn names it.
    private static IPrincipal pullerPrincipal(String roleArn) {
        String account = roleArn.split(":")[4];
        return new ArnPrincipal("arn:aws:iam::%s:root".formatted(account))
                .withConditions(Map.of("ArnEquals", Map.of("aws:PrincipalArn", roleArn)));
    }

    private static String readProtectedResourceMetadata(java.nio.file.Path file) {
        try {
            return Files.readString(file);
        } catch (IOException e) {
            throw new java.io.UncheckedIOException("Cannot read " + file, e);
        }
    }
}
